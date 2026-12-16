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
