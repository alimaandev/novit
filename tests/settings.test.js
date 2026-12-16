import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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
let settings

const settingsFile = () => join(userData, 'settings.json')

async function readStored() {
  return JSON.parse(await readFile(settingsFile(), 'utf8'))
}

beforeEach(async () => {
  vi.resetModules()
  userData = await mkdtemp(join(tmpdir(), 'novit-settings-'))
  env.userData = userData
  settings = await import('../src/main/settings.js')
})

afterEach(async () => {
  await rm(userData, { recursive: true, force: true })
})

describe('settings defaults', () => {
  it('returns v2 defaults when no file exists', async () => {
    const loaded = await settings.loadSettings()
    expect(loaded).toMatchObject({
      schemaVersion: 2,
      theme: 'paper',
      lastProject: 'Inbox',
      captureProject: 'Inbox',
      tasksNote: 'Inbox/Tasks',
      editorMode: 'split'
    })
    expect(loaded.shortcuts).toEqual(settings.DEFAULT_SHORTCUTS)
  })

  it('getSettings returns a fresh copy before loading', () => {
    const first = settings.getSettings()
    first.theme = 'midnight'
    expect(settings.getSettings().theme).toBe('paper')
  })

  it('falls back to defaults for corrupt files', async () => {
    await writeFile(settingsFile(), '{not valid json', 'utf8')
    const loaded = await settings.loadSettings()
    expect(loaded.theme).toBe('paper')
    expect(loaded.shortcuts).toEqual(settings.DEFAULT_SHORTCUTS)
  })
})

describe('settings merging', () => {
  it('merges partial files with defaults and fills missing shortcuts', async () => {
    await writeFile(
      settingsFile(),
      JSON.stringify({
        theme: 'sage',
        shortcuts: { toggleWindow: 'CommandOrControl+Alt+N' }
      }),
      'utf8'
    )

    const loaded = await settings.loadSettings()
    expect(loaded.theme).toBe('sage')
    expect(loaded.editorMode).toBe('split')
    expect(loaded.shortcuts.toggleWindow).toBe('CommandOrControl+Alt+N')
    expect(loaded.shortcuts.quickCapture).toBe(settings.DEFAULT_SHORTCUTS.quickCapture)
    expect(loaded.shortcuts.quickTask).toBe(settings.DEFAULT_SHORTCUTS.quickTask)
  })

  it('ignores non-object patches instead of throwing', async () => {
    const loaded = await settings.loadSettings()
    const next = await settings.updateSettings(null)
    expect(next.theme).toBe(loaded.theme)
    expect(next.shortcuts).toEqual(loaded.shortcuts)
  })
})

describe('settings persistence', () => {
  it('updates nested values and writes the file atomically', async () => {
    await settings.loadSettings()

    const next = await settings.updateSettings({
      theme: 'ink',
      shortcuts: { quickTask: 'CommandOrControl+Alt+T' }
    })

    expect(next.theme).toBe('ink')
    expect(next.shortcuts.quickTask).toBe('CommandOrControl+Alt+T')
    expect(next.shortcuts.search).toBe(settings.DEFAULT_SHORTCUTS.search)

    const stored = await readStored()
    expect(stored.theme).toBe('ink')
    expect(stored.shortcuts.quickTask).toBe('CommandOrControl+Alt+T')
    expect(stored.shortcuts.toggleWindow).toBe(settings.DEFAULT_SHORTCUTS.toggleWindow)

    await expect(readFile(`${settingsFile()}.tmp`, 'utf8')).rejects.toThrow()
  })

  it('keeps the in-memory cache in sync without re-reading the file', async () => {
    await settings.loadSettings()
    await settings.updateSettings({ theme: 'forest' })
    await writeFile(settingsFile(), JSON.stringify({ theme: 'snow' }), 'utf8')

    const loaded = await settings.loadSettings()
    expect(loaded.theme).toBe('forest')
    expect(settings.getSettings().theme).toBe('forest')
  })

  it('persists an updated tasks note path', async () => {
    await settings.loadSettings()
    await settings.updateSettings({ tasksNote: 'Work/MyTasks' })

    const stored = await readStored()
    expect(stored.tasksNote).toBe('Work/MyTasks')
  })

  it('creates the user data directory when needed', async () => {
    const nested = join(userData, 'nested', 'profile')
    env.userData = nested
    vi.resetModules()
    settings = await import('../src/main/settings.js')

    await settings.updateSettings({ theme: 'rose' })
    const stored = JSON.parse(await readFile(join(nested, 'settings.json'), 'utf8'))
    expect(stored.theme).toBe('rose')
  })
})
