import { scanTaskLines, setTaskLineChecked } from '../shared/tasks.js'
import { ensureNote, normalizeRel, readNote, writeNote } from './notes'
import * as search from './search'
import { getSettings } from './settings'

const PRIORITY_WEIGHT = { high: 0, med: 1, low: 2 }

function sortTasks(a, b) {
  if (a.checked !== b.checked) return a.checked ? 1 : -1
  if (a.due && b.due && a.due !== b.due) return a.due.localeCompare(b.due)
  if (a.due && !b.due) return -1
  if (!a.due && b.due) return 1
  const pa = a.priority ? PRIORITY_WEIGHT[a.priority] : 3
  const pb = b.priority ? PRIORITY_WEIGHT[b.priority] : 3
  if (pa !== pb) return pa - pb
  return b.mtime - a.mtime
}

export async function listTasks() {
  await search.ensureIndex()
  const tasks = []
  for (const doc of search.getDocs().values()) {
    for (const task of scanTaskLines(doc.body)) {
      tasks.push({
        ...task,
        path: doc.path,
        title: doc.title,
        project: doc.project,
        mtime: doc.mtime
      })
    }
  }
  return tasks.sort(sortTasks)
}

export async function toggleTask(path, line, checked) {
  const rel = normalizeRel(path)
  const text = await readNote(rel)
  const lines = text.split('\n')
  const index = Number(line) - 1
  if (index < 0 || index >= lines.length) return false
  const next = setTaskLineChecked(lines[index], Boolean(checked))
  if (next === null) return false
  lines[index] = next
  await writeNote(rel, lines.join('\n'))
  await search.reindexPath(rel)
  return true
}

export function tasksNotePath() {
  const settings = getSettings()
  const configured = normalizeRel(settings.tasksNote || 'Inbox/Tasks')
  const withExtension = configured.toLowerCase().endsWith('.md') ? configured : `${configured}.md`
  return withExtension.includes('/') ? withExtension : `Inbox/${withExtension}`
}

export async function quickAddTask(text) {
  const lines = String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return { notePath: tasksNotePath(), added: 0 }

  const notePath = tasksNotePath()
  await ensureNote(notePath)
  const existing = await readNote(notePath)
  const addition = lines.map((line) => `- [ ] ${line}`).join('\n')
  const separator = !existing || existing.endsWith('\n') ? '' : '\n'
  const next = `${existing}${separator}${addition}\n`
  await writeNote(notePath, next)
  await search.reindexPath(notePath)
  return { notePath, added: lines.length }
}
