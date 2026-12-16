import { contextBridge, ipcRenderer } from 'electron'

function subscribe(channel, callback) {
  const handler = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

// Quick capture may be requested before the capture page finishes loading its
// API consumers, so keep the latest request and replay it on subscription.
let lastCaptureOpen = null
const captureOpenSubscribers = new Set()
ipcRenderer.on('capture:open', (_event, payload) => {
  lastCaptureOpen = payload
  for (const callback of captureOpenSubscribers) callback(payload)
})

function subscribeCaptureOpen(callback) {
  captureOpenSubscribers.add(callback)
  if (lastCaptureOpen) callback(lastCaptureOpen)
  return () => captureOpenSubscribers.delete(callback)
}

const api = {
  notes: {
    list: (project) => ipcRenderer.invoke('notes:list', project),
    read: (path) => ipcRenderer.invoke('notes:read', path),
    write: (path, text) => ipcRenderer.invoke('notes:write', path, text),
    create: (project, title) => ipcRenderer.invoke('notes:create', project, title),
    rename: (path, title) => ipcRenderer.invoke('notes:rename', path, title),
    delete: (path) => ipcRenderer.invoke('notes:delete', path),
    move: (path, project) => ipcRenderer.invoke('notes:move', path, project)
  },
  projects: {
    list: () => ipcRenderer.invoke('projects:list'),
    create: (name) => ipcRenderer.invoke('projects:create', name),
    rename: (oldName, newName) => ipcRenderer.invoke('projects:rename', oldName, newName),
    delete: (name) => ipcRenderer.invoke('projects:delete', name)
  },
  search: {
    query: (text) => ipcRenderer.invoke('search:query', text)
  },
  tasks: {
    list: () => ipcRenderer.invoke('tasks:list'),
    toggle: (path, line, checked) => ipcRenderer.invoke('tasks:toggle', path, line, checked),
    quickAdd: (text) => ipcRenderer.invoke('tasks:quick-add', text)
  },
  snippets: {
    list: () => ipcRenderer.invoke('snippets:list')
  },
  attachments: {
    save: (payload) => ipcRenderer.invoke('attachments:save', payload)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    updateShortcuts: (shortcuts) => ipcRenderer.invoke('settings:shortcuts', shortcuts),
    shortcutStatus: () => ipcRenderer.invoke('settings:shortcut-status')
  },
  capture: {
    save: (payload) => ipcRenderer.invoke('capture:save', payload),
    open: (mode) => ipcRenderer.invoke('capture:open', mode)
  },
  window: {
    isAlwaysOnTop: () => ipcRenderer.invoke('window:is-always-on-top'),
    toggleAlwaysOnTop: () => ipcRenderer.invoke('window:toggle-always-on-top'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    minimize: () => ipcRenderer.invoke('window:minimize'),
    hide: () => ipcRenderer.invoke('window:hide'),
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url)
  },
  onNotesChanged: (callback) => subscribe('notes:changed', callback),
  onOpenSearch: (callback) => subscribe('ui:open-search', callback),
  onOpenSettings: (callback) => subscribe('ui:open-settings', callback),
  onNewNoteRequested: (callback) => subscribe('tray:new-note', callback),
  onCaptureOpen: (callback) => subscribeCaptureOpen(callback),
  onShortcutsStatus: (callback) => subscribe('shortcuts:status', callback),
  onAlwaysOnTopChanged: (callback) => subscribe('window:always-on-top-changed', callback),
  onMaximizedChanged: (callback) => subscribe('window:maximized-changed', callback)
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('novit', api)
  } catch (error) {
    console.error(error)
  }
} else {
  window.novit = api
}
