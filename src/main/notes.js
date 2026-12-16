import { app } from 'electron'
import { join, resolve, sep, basename, dirname, extname } from 'path'
import {
  readdir,
  readFile,
  writeFile,
  mkdir,
  rename,
  unlink,
  stat,
  copyFile,
  rm
} from 'fs/promises'

// Reserved names are stored lowercase and compared case-insensitively.
const RESERVED_PROJECTS = new Set(['all', '.attachments', '.backup-v1', '.novit'])
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
const listeners = new Set()

let ensured = false

export function workspaceRoot() {
  return join(app.getPath('userData'), 'notes')
}

export function attachmentsRoot() {
  return join(workspaceRoot(), '.attachments')
}

export function onChange(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify(event) {
  for (const listener of listeners) {
    try {
      listener(event)
    } catch (err) {
      console.error('notes listener failed:', err)
    }
  }
}

export function normalizeRel(rel) {
  return String(rel || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
}

function assertNoteRel(rel) {
  const norm = normalizeRel(rel)
  if (!norm || !norm.toLowerCase().endsWith('.md')) throw new Error('Invalid note path')
  const parts = norm.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..' || part.startsWith('.'))) {
    throw new Error('Invalid note path')
  }
  return norm
}

export function resolveInWorkspace(rel) {
  const norm = normalizeRel(rel)
  const root = workspaceRoot()
  const full = resolve(root, norm)
  if (full !== root && !full.startsWith(root + sep)) throw new Error('Invalid path')
  return full
}

function resolveNote(rel) {
  return resolveInWorkspace(assertNoteRel(rel))
}

export function sanitizeName(input, maxLength = 80) {
  let cleaned = [...String(input ?? '')]
    .filter((ch) => ch.charCodeAt(0) > 31 && ch.charCodeAt(0) !== 127)
    .join('')
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[.\s]+$/g, '')
    .trim()
    .slice(0, maxLength)
    .trim()
  if (!cleaned) return null
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(cleaned)) cleaned = `_${cleaned}`
  return cleaned
}

export function stripMarkdownExtension(name) {
  return String(name ?? '').replace(/\.md$/i, '')
}

function cleanProjectName(input) {
  const clean = sanitizeName(input, 60)
  if (!clean) throw new Error('Project name is required')
  if (clean.startsWith('.') || RESERVED_PROJECTS.has(clean.toLowerCase())) {
    throw new Error(`"${clean}" is a reserved project name`)
  }
  return clean
}

async function exists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function uniqueFilename(dir, base) {
  let candidate = base
  let counter = 1
  while (await exists(join(dir, `${candidate}.md`))) {
    counter += 1
    candidate = `${base} (${counter})`
  }
  return `${candidate}.md`
}

async function migrateLegacyNotes(root) {
  const entries = await readdir(root, { withFileTypes: true })
  const legacy = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .map((entry) => entry.name)
  if (legacy.length === 0) return

  const inbox = join(root, 'Inbox')
  const backup = join(root, '.backup-v1')
  await mkdir(inbox, { recursive: true })
  await mkdir(backup, { recursive: true })

  for (const name of legacy) {
    const source = join(root, name)
    const backupTarget = join(backup, name)
    try {
      if (!(await exists(backupTarget))) await copyFile(source, backupTarget)
    } catch (err) {
      console.warn('Backup failed for', name, err)
    }
    try {
      const target = join(inbox, await uniqueFilename(inbox, basename(name, '.md')))
      await rename(source, target)
    } catch (err) {
      console.error('Migration failed for', name, err)
    }
  }
  console.log(`Novit migrated ${legacy.length} legacy note(s) into Inbox.`)
}

export async function ensureWorkspace() {
  if (ensured) return
  const root = workspaceRoot()
  await mkdir(root, { recursive: true })
  await migrateLegacyNotes(root)
  await mkdir(join(root, 'Inbox'), { recursive: true })
  ensured = true
}

export async function listProjects() {
  await ensureWorkspace()
  const entries = await readdir(workspaceRoot(), { withFileTypes: true })
  const projects = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !entry.name.startsWith('.') &&
        !RESERVED_PROJECTS.has(entry.name.toLowerCase())
    )
    .map((entry) => entry.name)
  const rest = projects.filter((name) => name !== 'Inbox').sort(collator.compare)
  return ['Inbox', ...rest]
}

export async function ensureProject(name) {
  await ensureWorkspace()
  const clean = cleanProjectName(name || 'Inbox')
  await mkdir(join(workspaceRoot(), clean), { recursive: true })
  return clean
}

export async function createProject(name) {
  await ensureWorkspace()
  const clean = cleanProjectName(name)
  const dir = join(workspaceRoot(), clean)
  if (await exists(dir)) throw new Error(`Project "${clean}" already exists`)
  await mkdir(dir)
  notify({ type: 'projects' })
  return clean
}

export async function renameProject(oldName, newName) {
  await ensureWorkspace()
  const projects = await listProjects()
  if (!projects.includes(oldName)) throw new Error('Project not found')
  if (oldName === 'Inbox') throw new Error('The Inbox project cannot be renamed')
  const clean = cleanProjectName(newName)
  if (clean === oldName) return oldName
  const target = join(workspaceRoot(), clean)
  if (await exists(target)) throw new Error(`Project "${clean}" already exists`)
  await rename(join(workspaceRoot(), oldName), target)
  notify({ type: 'rebuild' })
  return clean
}

export async function deleteProject(name) {
  await ensureWorkspace()
  if (name === 'Inbox') throw new Error('The Inbox project cannot be deleted')
  const projects = await listProjects()
  if (!projects.includes(name)) throw new Error('Project not found')

  const projectDir = join(workspaceRoot(), name)
  const entries = await readdir(projectDir, { withFileTypes: true })
  const unsupported = entries.filter(
    (entry) => !entry.isFile() || !entry.name.toLowerCase().endsWith('.md')
  )
  if (unsupported.length > 0) {
    throw new Error('This project contains non-Markdown files. Move them out before deleting it.')
  }

  const inbox = join(workspaceRoot(), 'Inbox')
  await mkdir(inbox, { recursive: true })
  const moved = []
  for (const entry of entries) {
    const from = `${name}/${entry.name}`
    const targetName = await uniqueFilename(inbox, basename(entry.name, '.md'))
    const to = join(inbox, targetName)
    await rename(join(projectDir, entry.name), to)
    moved.push({ from, to: `Inbox/${targetName}` })
  }
  await rm(projectDir, { recursive: true, force: true })
  notify({ type: 'rebuild' })
  return moved
}
