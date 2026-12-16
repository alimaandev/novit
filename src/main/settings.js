import { app } from 'electron'
import { join, dirname } from 'path'
import { readFile, writeFile, rename, mkdir, unlink } from 'fs/promises'

export const SHORTCUT_ACTIONS = ['toggleWindow', 'quickCapture', 'quickTask', 'search']

export const DEFAULT_SHORTCUTS = {
  toggleWindow: 'CommandOrControl+Shift+N',
  quickCapture: 'CommandOrControl+Shift+Space',
  quickTask: 'CommandOrControl+Shift+T',
  search: 'CommandOrControl+Shift+F'
}

const DEFAULTS = {
  schemaVersion: 2,
  theme: 'paper',
  lastProject: 'Inbox',
  captureProject: 'Inbox',
  tasksNote: 'Inbox/Tasks',
  editorMode: 'split',
  shortcuts: DEFAULT_SHORTCUTS
}

let cache = null

function settingsPath() {
  return join(app.getPath('userData'), 'settings.json')
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function merge(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return base
  const next = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      next[key] = merge(base[key] && typeof base[key] === 'object' ? base[key] : {}, value)
    } else if (value !== undefined) {
      next[key] = value
    }
  }
  return next
}

async function persist(settings) {
  const file = settingsPath()
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  await writeFile(tmp, JSON.stringify(settings, null, 2), 'utf-8')
  try {
    await rename(tmp, file)
  } catch {
    try {
      await unlink(file)
    } catch {
      // ignore: the file may not exist yet
    }
    await rename(tmp, file)
  }
}

export async function loadSettings() {
  if (cache) return cache
  try {
    const raw = await readFile(settingsPath(), 'utf-8')
    cache = merge(clone(DEFAULTS), JSON.parse(raw))
  } catch {
    cache = clone(DEFAULTS)
  }
  cache.shortcuts = { ...DEFAULT_SHORTCUTS, ...(cache.shortcuts || {}) }
  return cache
}

export function getSettings() {
  return cache || clone(DEFAULTS)
}

export async function updateSettings(patch) {
  const current = await loadSettings()
  const next = merge(clone(current), patch)
  next.shortcuts = { ...DEFAULT_SHORTCUTS, ...(next.shortcuts || {}) }
  cache = next
  await persist(next)
  return next
}
