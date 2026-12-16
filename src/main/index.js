import { app, shell, BrowserWindow, ipcMain, Tray, Menu, nativeImage } from 'electron'
import { join } from 'path'
import { watch } from 'fs'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import winIcon from '../../N.ico?asset'
import * as notes from './notes'
import * as search from './search'
import { listTasks, quickAddTask, toggleTask } from './tasks'
import { listSnippets } from './snippets'
import { installMediaProtocol, registerMediaScheme, saveAttachment } from './attachments'
import { DEFAULT_SHORTCUTS, getSettings, loadSettings, updateSettings } from './settings'
import { registerShortcuts, unregisterShortcuts } from './shortcuts'

registerMediaScheme()

// Allow an isolated data directory for portable installs and smoke tests.
if (process.env.NOVIT_USER_DATA) {
  app.setPath('userData', process.env.NOVIT_USER_DATA)
}

const THEMES = ['paper', 'snow', 'sage', 'rose', 'ink', 'dusk', 'forest', 'midnight']
const EDITOR_MODES = ['edit', 'split', 'preview']

let mainWindow = null
let captureWindow = null
let tray = null
let shortcutFailures = []
let workspaceWatcher = null
const watchTimers = new Map()

const gotLock = app.requestSingleInstanceLock()

function loadRenderer(win, page) {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    const base = process.env['ELECTRON_RENDERER_URL']
    return win.loadURL(page === 'index.html' ? base : `${base}/${page}`)
  }
  return win.loadFile(join(__dirname, `../renderer/${page}`))
}

function sendToWindow(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) sendToWindow(win, channel, payload)
}

function showMain() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function toggleWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow()
    return
  }
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide()
  } else {
    showMain()
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 680,
    minWidth: 720,
    minHeight: 480,
    show: false,
    frame: false,
    resizable: true,
    maximizable: true,
    fullscreenable: false,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    backgroundColor: '#f7f7f5',
    icon: process.platform === 'win32' ? winIcon : icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  mainWindow.on('maximize', () => sendToWindow(mainWindow, 'window:maximized-changed', true))
  mainWindow.on('unmaximize', () => sendToWindow(mainWindow, 'window:maximized-changed', false))
  mainWindow.on('focus', () => sendToWindow(mainWindow, 'window:focus-changed', true))
  mainWindow.on('blur', () => sendToWindow(mainWindow, 'window:focus-changed', false))

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:\/\//i.test(details.url)) shell.openExternal(details.url)
    return { action: 'deny' }
  })

  loadRenderer(mainWindow, 'index.html')
}

async function ensureCaptureWindow() {
  if (captureWindow && !captureWindow.isDestroyed()) return captureWindow
  const win = new BrowserWindow({
    width: 580,
    height: 218,
    show: false,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#f7f7f5',
    icon: process.platform === 'win32' ? winIcon : icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })
  captureWindow = win
  win.on('closed', () => {
    if (captureWindow === win) captureWindow = null
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  await loadRenderer(win, 'capture.html')
  return win
}

async function openCapture(mode = 'note') {
  try {
    const win = await ensureCaptureWindow()
    if (!win) return
    sendToWindow(win, 'capture:open', { mode })
    win.center()
    win.show()
    win.focus()
  } catch (err) {
    console.error('Could not open quick capture:', err)
  }
}

function createTray() {
  const traySource = process.platform === 'win32' ? winIcon : icon
  const trayImage = nativeImage.createFromPath(traySource).resize({ width: 16, height: 16 })
  tray = new Tray(trayImage)
  tray.setToolTip('Novit')
  tray.on('click', toggleWindow)
  updateTray()
}

function updateTray() {
  if (!tray) return
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Quick capture', click: () => openCapture('note') },
      { label: 'Quick task', click: () => openCapture('task') },
      {
        label: 'New note',
        click: () => {
          showMain()
          sendToWindow(mainWindow, 'tray:new-note')
        }
      },
      { type: 'separator' },
      { label: 'Show / Hide', click: toggleWindow },
      {
        label: 'Settings',
        click: () => {
          showMain()
          sendToWindow(mainWindow, 'ui:open-settings')
        }
      },
      { type: 'separator' },
      { label: 'Quit Novit', click: () => app.quit() }
    ])
  )
}

function shortcutHandlers() {
  return {
    toggleWindow,
    quickCapture: () => openCapture('note'),
    quickTask: () => openCapture('task'),
    search: () => {
      showMain()
      sendToWindow(mainWindow, 'ui:open-search')
    }
  }
}

function deriveCaptureTitle(text) {
  const first = text
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
  const cleaned = (first || '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleaned) return cleaned.slice(0, 60)
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  return `Capture ${stamp}`
}

function sanitizeSettingsPatch(patch) {
  const allowed = {}
  if (!patch || typeof patch !== 'object') return allowed
  if (THEMES.includes(patch.theme)) allowed.theme = patch.theme
  if (EDITOR_MODES.includes(patch.editorMode)) allowed.editorMode = patch.editorMode
  for (const key of ['lastProject', 'captureProject']) {
    if (typeof patch[key] === 'string' && patch[key].length > 0 && patch[key].length <= 60) {
      allowed[key] = patch[key]
    }
  }
  if (
    typeof patch.tasksNote === 'string' &&
    patch.tasksNote.length > 0 &&
    patch.tasksNote.length <= 160
  ) {
    allowed.tasksNote = patch.tasksNote
  }
  return allowed
}

async function handleCaptureSave(_event, payload) {
  const text = String(payload?.text || '').trim()
  if (!text) return null
  const mode = payload?.mode === 'task' ? 'task' : 'note'

  if (mode === 'task') {
    const result = await quickAddTask(text)
    return { ...result, mode }
  }

  const project = payload?.project || getSettings().captureProject || 'Inbox'
  const note = await notes.createNote(project, deriveCaptureTitle(text))
  await notes.writeNote(note.path, `${text}\n`)
  await search.reindexPath(note.path)
  await updateSettings({ captureProject: note.project })
  return { notePath: note.path, mode }
}

function registerIpc() {
  const senderWindow = (event) => BrowserWindow.fromWebContents(event.sender)

  ipcMain.handle('projects:list', () => notes.listProjects())
  ipcMain.handle('projects:create', (_event, name) => notes.createProject(name))
  ipcMain.handle('projects:rename', (_event, oldName, newName) =>
    notes.renameProject(oldName, newName)
  )
  ipcMain.handle('projects:delete', (_event, name) => notes.deleteProject(name))

  ipcMain.handle('notes:list', (_event, project) => notes.listNotes(project || 'All'))
  ipcMain.handle('notes:read', (_event, path) => notes.readNote(path))
  ipcMain.handle('notes:write', (_event, path, text) => notes.writeNote(path, text))
  ipcMain.handle('notes:create', (_event, project, title) => notes.createNote(project, title))
  ipcMain.handle('notes:rename', (_event, path, title) => notes.renameNote(path, title))
  ipcMain.handle('notes:delete', (_event, path) => notes.deleteNote(path))
  ipcMain.handle('notes:move', (_event, path, project) => notes.moveNote(path, project))

  ipcMain.handle('search:query', (_event, text) => search.query(text))

  ipcMain.handle('tasks:list', () => listTasks())
  ipcMain.handle('tasks:toggle', (_event, path, line, checked) => toggleTask(path, line, checked))
  ipcMain.handle('tasks:quick-add', (_event, text) => quickAddTask(text))

  ipcMain.handle('snippets:list', () => listSnippets())

  ipcMain.handle('attachments:save', (_event, payload) => saveAttachment(payload || {}))

  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:update', async (_event, patch) =>
    updateSettings(sanitizeSettingsPatch(patch))
  )
  ipcMain.handle('settings:shortcuts', async (_event, shortcuts) => {
    const clean = {}
    for (const action of Object.keys(DEFAULT_SHORTCUTS)) {
      clean[action] =
        typeof shortcuts?.[action] === 'string'
          ? shortcuts[action].trim()
          : DEFAULT_SHORTCUTS[action]
    }
    const next = await updateSettings({ shortcuts: clean })
    shortcutFailures = registerShortcuts(next.shortcuts, shortcutHandlers())
    updateTray()
    broadcast('shortcuts:status', shortcutFailures)
    return { settings: next, failures: shortcutFailures }
  })
  ipcMain.handle('settings:shortcut-status', () => shortcutFailures)

  ipcMain.handle('capture:save', handleCaptureSave)
  ipcMain.handle('capture:open', (_event, mode) => openCapture(mode === 'task' ? 'task' : 'note'))

  ipcMain.handle('window:is-always-on-top', (event) => {
    const win = senderWindow(event)
    return win ? win.isAlwaysOnTop() : false
  })

  ipcMain.handle('window:toggle-always-on-top', (event) => {
    const win = senderWindow(event)
    if (!win) return false
    const next = !win.isAlwaysOnTop()
    win.setAlwaysOnTop(next)
    sendToWindow(win, 'window:always-on-top-changed', next)
    return next
  })

  ipcMain.handle('window:toggle-maximize', (event) => {
    const win = senderWindow(event)
    if (!win) return false
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    return win.isMaximized()
  })

  ipcMain.handle('window:minimize', (event) => senderWindow(event)?.minimize())
  ipcMain.handle('window:hide', (event) => senderWindow(event)?.hide())
  ipcMain.handle('app:open-external', (_event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) return shell.openExternal(url)
    return null
  })
}

async function handleNotesChange(event) {
  try {
    if (event.type === 'update' || event.type === 'create') {
      await search.reindexPath(event.path)
    } else if (event.type === 'delete') {
      await search.removePath(event.path)
    } else if (event.type === 'rename') {
      await search.removePath(event.previousPath)
      await search.reindexPath(event.path)
    } else if (event.type === 'rebuild') {
      await search.reindexAll()
    }
  } catch (err) {
    console.error('Search index sync failed:', err)
  }
  broadcast('notes:changed', event)
}

function startWorkspaceWatcher() {
  try {
    workspaceWatcher = watch(notes.workspaceRoot(), { recursive: true }, (eventType, filename) => {
      if (!filename) return
      const rel = String(filename).replace(/\\/g, '/')
      if (!rel.toLowerCase().endsWith('.md')) return
      if (rel.split('/').some((part) => part.startsWith('.'))) return
      clearTimeout(watchTimers.get(rel))
      watchTimers.set(
        rel,
        setTimeout(async () => {
          watchTimers.delete(rel)
          try {
            await search.reindexPath(rel)
          } catch (err) {
            console.error('External note reindex failed:', err)
          }
          broadcast('notes:changed', { type: 'external', path: rel })
        }, 350)
      )
    })
    workspaceWatcher.on('error', (err) => console.warn('Workspace watcher error:', err))
  } catch (err) {
    console.warn('Could not watch the notes workspace:', err)
  }
}

async function boot() {
  electronApp.setAppUserModelId('com.novit.app')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  await loadSettings()
  await notes.ensureWorkspace()
  installMediaProtocol()
  try {
    await search.reindexAll()
  } catch (err) {
    console.error('Initial search index build failed:', err)
  }

  registerIpc()
  createMainWindow()
  createTray()
  shortcutFailures = registerShortcuts(getSettings().shortcuts, shortcutHandlers())
  updateTray()
  startWorkspaceWatcher()

  mainWindow?.webContents.once('did-finish-load', () => {
    sendToWindow(mainWindow, 'shortcuts:status', shortcutFailures)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    else showMain()
  })
}

notes.onChange(handleNotesChange)

if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => showMain())

  app.whenReady().then(boot)

  app.on('will-quit', () => {
    unregisterShortcuts()
    workspaceWatcher?.close()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
