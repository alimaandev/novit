import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ userData: '' }))

vi.mock('electron', () => ({
  app: {
    getPath: () => env.userData
  }
}))

let userData
let notes

const root = () => join(userData, 'notes')
const inbox = () => join(root(), 'Inbox')

async function fileExists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

beforeEach(async () => {
  vi.resetModules()
  userData = await mkdtemp(join(tmpdir(), 'novit-notes-'))
  env.userData = userData
  notes = await import('../src/main/notes.js')
})

afterEach(async () => {
  await rm(userData, { recursive: true, force: true })
})

describe('sanitizeName', () => {
  it('cleans separators, control characters, spacing and trailing dots', () => {
    expect(notes.sanitizeName('  Hello   World  ')).toBe('Hello World')
    expect(notes.sanitizeName('a/b\\c:d*e?f"g<h>i|j')).toBe('abcdefghij')
    expect(notes.sanitizeName('A\u0001B\u007fC')).toBe('ABC')
    expect(notes.sanitizeName('Name...')).toBe('Name')
    expect(notes.sanitizeName('a'.repeat(100), 10)).toBe('aaaaaaaaaa')
  })

  it('protects Windows device names', () => {
    expect(notes.sanitizeName('CON')).toBe('_CON')
    expect(notes.sanitizeName('con.txt')).toBe('_con.txt')
    expect(notes.sanitizeName('LPT1')).toBe('_LPT1')
  })

  it('returns null when nothing usable remains', () => {
    expect(notes.sanitizeName('   ')).toBeNull()
    expect(notes.sanitizeName('...')).toBeNull()
    expect(notes.sanitizeName(null)).toBeNull()
    expect(notes.sanitizeName(undefined)).toBeNull()
  })
})

describe('path helpers', () => {
  it('normalizes separators and strips Markdown extensions', () => {
    expect(notes.normalizeRel('\\Inbox\\Note.md')).toBe('Inbox/Note.md')
    expect(notes.stripMarkdownExtension('Note.MD')).toBe('Note')
    expect(notes.projectOf('Work/Note.md')).toBe('Work')
    expect(notes.projectOf('Note.md')).toBe('Inbox')
    expect(notes.fileExtension('Image.PNG')).toBe('.png')
  })

  it('resolves paths inside the workspace and blocks escapes', () => {
    expect(notes.resolveInWorkspace('Inbox/Note.md')).toBe(join(root(), 'Inbox', 'Note.md'))
    expect(() => notes.resolveInWorkspace('../escape.md')).toThrow('Invalid path')
    expect(() => notes.resolveInWorkspace('Inbox/../../escape.md')).toThrow('Invalid path')
  })
})

describe('workspace migration', () => {
  it('moves legacy root notes into Inbox and keeps backups', async () => {
    await mkdir(root(), { recursive: true })
    await writeFile(join(root(), 'Legacy One.md'), '# Legacy One\n\n- [ ] Task\n', 'utf8')
    await writeFile(join(root(), 'notes.txt'), 'not markdown', 'utf8')

    await notes.ensureWorkspace()

    expect(await readFile(join(inbox(), 'Legacy One.md'), 'utf8')).toContain('# Legacy One')
    expect(await fileExists(join(root(), '.backup-v1', 'Legacy One.md'))).toBe(true)
    expect(await fileExists(join(root(), 'Legacy One.md'))).toBe(false)
    expect(await fileExists(join(root(), 'notes.txt'))).toBe(true)
    expect(await notes.listProjects()).toEqual(['Inbox'])

    const listed = await notes.listNotes('All')
    expect(listed.map((note) => note.title)).toContain('Legacy One')
  })

  it('avoids overwriting existing notes during migration', async () => {
    await mkdir(inbox(), { recursive: true })
    await writeFile(join(inbox(), 'Tasks.md'), 'existing', 'utf8')
    await writeFile(join(root(), 'Tasks.md'), 'legacy', 'utf8')

    await notes.ensureWorkspace()

    const titles = (await notes.listNotes('Inbox')).map((note) => note.title)
    expect(titles).toEqual(expect.arrayContaining(['Tasks', 'Tasks (2)']))
    expect(await readFile(join(inbox(), 'Tasks.md'), 'utf8')).toBe('existing')
    expect(await readFile(join(inbox(), 'Tasks (2).md'), 'utf8')).toBe('legacy')
  })

  it('is idempotent', async () => {
    await mkdir(root(), { recursive: true })
    await writeFile(join(root(), 'Once.md'), 'one', 'utf8')

    await notes.ensureWorkspace()
    await notes.ensureWorkspace()

    expect(await readFile(join(inbox(), 'Once.md'), 'utf8')).toBe('one')
    expect(await notes.listNotes('Inbox')).toHaveLength(1)
  })
})

describe('projects', () => {
  it('sanitizes, lists Inbox first and rejects invalid names', async () => {
    await notes.ensureWorkspace()

    const created = await notes.createProject('  Work / Stuff? ')
    expect(created).toBe('Work Stuff')
    expect(await notes.listProjects()).toEqual(['Inbox', 'Work Stuff'])

    await expect(notes.createProject('Work Stuff')).rejects.toThrow('already exists')
    await expect(notes.createProject('All')).rejects.toThrow('reserved')
    await expect(notes.createProject('.hidden')).rejects.toThrow('reserved')
    await expect(notes.createProject('...')).rejects.toThrow('required')
  })

  it('renames projects and refuses collisions or the Inbox', async () => {
    await notes.createProject('Work')
    await notes.createProject('Archive')

    await expect(notes.renameProject('Work', 'Archive')).rejects.toThrow('already exists')
    await expect(notes.renameProject('Inbox', 'Home')).rejects.toThrow('cannot be renamed')
    await expect(notes.renameProject('Missing', 'Other')).rejects.toThrow('not found')

    expect(await notes.renameProject('Work', ' Deep Work ')).toBe('Deep Work')
    expect(await notes.listProjects()).toEqual(['Inbox', 'Archive', 'Deep Work'])
  })

  it('deletes a project by moving Markdown notes into Inbox', async () => {
    await notes.createProject('Work')
    const alpha = await notes.createNote('Work', 'Alpha')
    const beta = await notes.createNote('Work', 'Beta')
    await notes.writeNote(alpha.path, 'alpha')
    await notes.writeNote(beta.path, 'beta')

    const moved = await notes.deleteProject('Work')
    expect(moved.map((entry) => entry.to)).toEqual(
      expect.arrayContaining(['Inbox/Alpha.md', 'Inbox/Beta.md'])
    )
    expect(await notes.listProjects()).not.toContain('Work')
    expect(await readFile(join(inbox(), 'Alpha.md'), 'utf8')).toBe('alpha')

    const existing = await notes.createNote('Inbox', 'Gamma')
    await notes.writeNote(existing.path, 'gamma')
    await notes.createProject('Other')
    const gamma = await notes.createNote('Other', 'Gamma')
    await notes.writeNote(gamma.path, 'other gamma')

    const collision = await notes.deleteProject('Other')
    expect(collision[0].to).toBe('Inbox/Gamma (2).md')
  })

  it('refuses to delete projects containing unsupported files', async () => {
    await notes.createProject('Work')
    await notes.createNote('Work', 'Note')
    await writeFile(join(root(), 'Work', 'image.png'), 'x', 'utf8')

    await expect(notes.deleteProject('Work')).rejects.toThrow('non-Markdown')
    expect(await notes.listProjects()).toContain('Work')
    await expect(notes.deleteProject('Inbox')).rejects.toThrow('cannot be deleted')
  })
})

describe('note CRUD', () => {
  it('creates unique, sanitized filenames with metadata', async () => {
    const first = await notes.createNote('Inbox', 'My: Note')
    expect(first).toMatchObject({ path: 'Inbox/My Note.md', title: 'My Note', project: 'Inbox' })

    const second = await notes.createNote('Inbox', 'My: Note')
    expect(second.path).toBe('Inbox/My Note (2).md')

    const untitled = await notes.createNote('Inbox', '')
    expect(untitled.path).toBe('Inbox/Untitled.md')

    const reserved = await notes.createNote('Inbox', 'CON')
    expect(reserved.path).toBe('Inbox/_CON.md')

    expect(await notes.getNoteMeta(first.path)).toMatchObject({
      path: 'Inbox/My Note.md',
      title: 'My Note',
      project: 'Inbox'
    })
  })

  it('reads, writes, renames and deletes notes', async () => {
    const note = await notes.createNote('Inbox', 'Draft')
    await notes.writeNote(note.path, '# Hello\n\nBody\n')
    expect(await notes.readNote(note.path)).toBe('# Hello\n\nBody\n')

    const renamed = await notes.renameNote(note.path, 'Final')
    expect(renamed.path).toBe('Inbox/Final.md')
    expect(await fileExists(join(inbox(), 'Draft.md'))).toBe(false)
    expect(await readFile(join(inbox(), 'Final.md'), 'utf8')).toContain('# Hello')

    const other = await notes.createNote('Inbox', 'Final')
    expect(other.path).toBe('Inbox/Final (2).md')
    await expect(notes.renameNote(renamed.path, 'Final (2)')).rejects.toThrow('already exists')

    await notes.deleteNote(renamed.path)
    expect(await notes.noteExists(renamed.path)).toBe(false)
    await expect(notes.readNote(renamed.path)).rejects.toThrow()
  })

  it('moves notes between projects without overwriting', async () => {
    const first = await notes.createNote('Inbox', 'Alpha')
    await notes.writeNote(first.path, 'first')
    await notes.createProject('Work')

    const moved = await notes.moveNote(first.path, 'Work')
    expect(moved.path).toBe('Work/Alpha.md')
    expect(await readFile(join(root(), 'Work', 'Alpha.md'), 'utf8')).toBe('first')

    const second = await notes.createNote('Inbox', 'Alpha')
    await notes.writeNote(second.path, 'second')
    const movedAgain = await notes.moveNote(second.path, 'Work')
    expect(movedAgain.path).toBe('Work/Alpha (2).md')
  })

  it('rejects paths outside the workspace or with unsupported extensions', async () => {
    await expect(notes.readNote('../outside.md')).rejects.toThrow('Invalid note path')
    await expect(notes.readNote('.hidden/Note.md')).rejects.toThrow('Invalid note path')
    await expect(notes.readNote('Inbox/Note.txt')).rejects.toThrow('Invalid note path')
    await expect(notes.readNote('Inbox')).rejects.toThrow('Invalid note path')
  })

  it('ensureNote creates a missing note once', async () => {
    expect(await notes.ensureNote('Inbox/New.md')).toBe(true)
    expect(await notes.ensureNote('Inbox/New.md')).toBe(false)
    expect(await notes.noteExists('Inbox/New.md')).toBe(true)
    expect(await notes.readNote('Inbox/New.md')).toBe('')
  })

  it('lists notes for one project or all projects', async () => {
    await notes.createNote('Inbox', 'Inbox Note')
    await notes.createProject('Work')
    await notes.createNote('Work', 'Work Note')

    const all = await notes.listNotes('All')
    expect(all.map((note) => note.path)).toEqual(
      expect.arrayContaining(['Inbox/Inbox Note.md', 'Work/Work Note.md'])
    )
    const work = await notes.listNotes('Work')
    expect(work.map((note) => note.path)).toEqual(['Work/Work Note.md'])
    const fallback = await notes.listNotes('Missing')
    expect(fallback.map((note) => note.project)).toContain('Inbox')
  })
})
