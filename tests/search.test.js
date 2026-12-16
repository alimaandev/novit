import { mkdtemp, rm } from 'node:fs/promises'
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
let search
let snippets
let tasks
let settings

async function seed(project, title, body) {
  await notes.ensureProject(project)
  const note = await notes.createNote(project, title)
  await notes.writeNote(note.path, body)
  return note
}

beforeEach(async () => {
  vi.resetModules()
  userData = await mkdtemp(join(tmpdir(), 'novit-search-'))
  env.userData = userData
  notes = await import('../src/main/notes.js')
  search = await import('../src/main/search.js')
  snippets = await import('../src/main/snippets.js')
  tasks = await import('../src/main/tasks.js')
  settings = await import('../src/main/settings.js')
  await settings.loadSettings()
})

afterEach(async () => {
  await rm(userData, { recursive: true, force: true })
})

describe('search', () => {
  it('finds notes by body text and returns snippets with line numbers', async () => {
    await seed(
      'Inbox',
      'Legacy One',
      [
        '# Legacy One',
        '',
        'Welcome to the migrated workspace.',
        '',
        '- [ ] Finish migration due:2026-12-15 !high #launch'
      ].join('\n')
    )
    await seed('Work', 'Unrelated', 'Nothing to see here.')

    await search.reindexAll()
    const results = await search.query('migration')

    expect(results.map((result) => result.title)).toEqual(['Legacy One'])
    expect(results[0]).toMatchObject({ project: 'Inbox', path: 'Inbox/Legacy One.md' })
    expect(results[0].snippet).toContain('migration')
    expect(results[0].line).toBe(5)
  })

  it('boosts title matches above body matches', async () => {
    await seed('Inbox', 'Alpha Report', 'Nothing about the query here.')
    await seed('Inbox', 'Beta', 'Alpha appears only in this body.')

    await search.reindexAll()
    const results = await search.query('alpha')

    expect(results.map((result) => result.title)).toEqual(
      expect.arrayContaining(['Alpha Report', 'Beta'])
    )
    expect(results[0].title).toBe('Alpha Report')
  })

  it('supports prefix search and ignores blank queries', async () => {
    await seed('Inbox', 'Migration', 'A note about migrating a workspace.')

    await search.reindexAll()
    expect((await search.query('migra')).map((result) => result.title)).toContain('Migration')
    expect(await search.query('')).toEqual([])
    expect(await search.query('   ')).toEqual([])
  })

  it('reindexes changed notes and removes deleted ones', async () => {
    const note = await seed('Inbox', 'Changing', 'oldword here')
    await search.reindexAll()
    expect((await search.query('oldword')).map((result) => result.title)).toContain('Changing')

    await notes.writeNote(note.path, 'newword here')
    await search.reindexPath(note.path)
    expect(await search.query('oldword')).toEqual([])
    expect((await search.query('newword')).map((result) => result.title)).toContain('Changing')

    await search.removePath(note.path)
    expect(await search.query('newword')).toEqual([])
  })

  it('exposes indexed documents through getDocs', async () => {
    await seed('Inbox', 'Doc Note', 'body')
    await search.reindexAll()

    const docs = search.getDocs()
    expect(docs.get('Inbox/Doc Note.md')).toMatchObject({
      title: 'Doc Note',
      body: 'body',
      project: 'Inbox'
    })
  })
})

describe('snippets', () => {
  it('collects fenced code blocks and skips empty ones', async () => {
    await seed(
      'Inbox',
      'Snippets',
      [
        '# Snippets',
        '',
        '```js',
        "const hello = 'world'",
        'console.log(hello)',
        '```',
        '',
        '```text',
        'plain text',
        '```',
        '',
        '```',
        '```',
        '',
        '~~~py',
        "print('hi')",
        '~~~'
      ].join('\n')
    )

    await search.reindexAll()
    const found = await snippets.listSnippets()

    expect(found).toHaveLength(3)
    expect(found.find((entry) => entry.language === 'js')).toMatchObject({
      path: 'Inbox/Snippets.md',
      line: 3,
      code: "const hello = 'world'\nconsole.log(hello)"
    })
    expect(found.find((entry) => entry.language === 'text')).toMatchObject({ code: 'plain text' })
    expect(found.find((entry) => entry.language === 'py')).toMatchObject({ code: "print('hi')" })
  })

  it('defaults to text for unlabeled fences', async () => {
    await seed('Inbox', 'Plain', ['```', 'line one', 'line two', '```'].join('\n'))
    await search.reindexAll()

    const found = await snippets.listSnippets()
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ language: 'text', code: 'line one\nline two' })
  })
})

describe('tasks', () => {
  it('aggregates tasks and sorts open work before completed work', async () => {
    await seed(
      'Inbox',
      'Tasks',
      [
        '- [ ] Later due:2026-12-31 !low',
        '- [ ] Soon due:2026-12-20 !high',
        '- [x] Done #done',
        '- [ ] Someday'
      ].join('\n')
    )

    const found = await tasks.listTasks()
    expect(found.map((task) => task.text)).toEqual(['Soon', 'Later', 'Someday', 'Done'])
    expect(found[0]).toMatchObject({
      path: 'Inbox/Tasks.md',
      title: 'Tasks',
      project: 'Inbox',
      checked: false,
      due: '2026-12-20',
      priority: 'high'
    })
    expect(found[2]).toMatchObject({ due: null, priority: null })
    expect(found[3].checked).toBe(true)
  })

  it('toggles a task line through Markdown and refreshes the index', async () => {
    await seed('Inbox', 'Toggle', '- [ ] Toggle me\n')
    await search.reindexAll()

    const [task] = await tasks.listTasks()
    expect(await tasks.toggleTask(task.path, task.line, true)).toBe(true)
    expect(await notes.readNote(task.path)).toBe('- [x] Toggle me\n')
    expect((await tasks.listTasks())[0].checked).toBe(true)

    expect(await tasks.toggleTask(task.path, 99, true)).toBe(false)
    expect(await tasks.toggleTask(task.path, 1, true)).toBe(true)
    expect(await notes.readNote(task.path)).toBe('- [x] Toggle me\n')
  })

  it('appends quick tasks to the configured tasks note', async () => {
    const result = await tasks.quickAddTask('First task\nSecond task')
    expect(result).toEqual({ notePath: 'Inbox/Tasks.md', added: 2 })
    expect(await notes.readNote('Inbox/Tasks.md')).toBe('- [ ] First task\n- [ ] Second task\n')

    const again = await tasks.quickAddTask('Third')
    expect(again.added).toBe(1)
    expect(await notes.readNote('Inbox/Tasks.md')).toBe(
      '- [ ] First task\n- [ ] Second task\n- [ ] Third\n'
    )

    expect(await tasks.quickAddTask('   \n')).toEqual({
      notePath: 'Inbox/Tasks.md',
      added: 0
    })
    expect(await notes.readNote('Inbox/Tasks.md')).toBe(
      '- [ ] First task\n- [ ] Second task\n- [ ] Third\n'
    )
  })

  it('does not create a note for an empty quick add', async () => {
    expect(await tasks.quickAddTask('')).toEqual({ notePath: 'Inbox/Tasks.md', added: 0 })
    expect(await notes.noteExists('Inbox/Tasks.md')).toBe(false)
  })

  it('resolves the tasks note path from settings', async () => {
    expect(tasks.tasksNotePath()).toBe('Inbox/Tasks.md')

    await settings.updateSettings({ tasksNote: 'Work/MyTasks' })
    expect(tasks.tasksNotePath()).toBe('Work/MyTasks.md')

    await settings.updateSettings({ tasksNote: 'Tasks' })
    expect(tasks.tasksNotePath()).toBe('Inbox/Tasks.md')
  })
})
