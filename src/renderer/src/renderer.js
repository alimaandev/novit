import {
  createEditor,
  wrapSelection,
  insertLink,
  insertCodeBlock,
  insertImageBlock,
  toggleHeading,
  toggleBulletList,
  toggleOrderedList,
  toggleQuote,
  toggleTask,
  jumpToLine
} from './editor.js'
import { renderInto, resolveRelativePath, copyText } from './markdown.js'
import { scanTaskLines, setTaskLineChecked } from '../../shared/tasks.js'

const $ = (id) => document.getElementById(id)

const THEMES = ['paper', 'snow', 'sage', 'rose', 'ink', 'dusk', 'forest', 'midnight']
const THEME_LABELS = {
  paper: 'Paper',
  snow: 'Snow',
  sage: 'Sage',
  rose: 'Rose',
  ink: 'Ink',
  dusk: 'Dusk',
  forest: 'Forest',
  midnight: 'Midnight'
}
const SHORTCUT_KEYS = ['toggleWindow', 'quickCapture', 'quickTask', 'search']
const DEFAULT_SHORTCUTS = {
  toggleWindow: 'CommandOrControl+Shift+N',
  quickCapture: 'CommandOrControl+Shift+Space',
  quickTask: 'CommandOrControl+Shift+T',
  search: 'CommandOrControl+Shift+F'
}

const elements = {
  titlebar: $('titlebar'),
  viewNav: $('view-nav'),
  viewTabs: [...document.querySelectorAll('.view-tab')],
  searchButton: $('btn-search'),
  settingsButton: $('btn-settings'),
  themeButton: $('btn-theme'),
  pinButton: $('btn-pin'),
  minimizeButton: $('btn-minimize'),
  maximizeButton: $('btn-maximize'),
  hideButton: $('btn-hide'),
  hotkeyHint: $('hotkey-hint'),

  projects: $('project-list'),
  newProject: $('btn-new-project'),
  noteSearch: $('note-search'),
  noteList: $('note-list'),
  noteCount: $('note-count'),
  newNote: $('btn-new-note'),

  viewNotes: $('view-notes'),
  viewTasks: $('view-tasks'),
  viewSnippets: $('view-snippets'),
  noteTitle: $('note-title'),
  noteProject: $('note-project'),
  tabs: [...document.querySelectorAll('.tab')],
  toolbar: $('toolbar'),
  content: $('content'),
  editorHost: $('editor-host'),
  preview: $('preview'),

  bold: $('btn-bold'),
  italic: $('btn-italic'),
  strike: $('btn-strike'),
  h1: $('btn-h1'),
  h2: $('btn-h2'),
  h3: $('btn-h3'),
  ul: $('btn-ul'),
  ol: $('btn-ol'),
  task: $('btn-task'),
  quote: $('btn-quote'),
  inlineCode: $('btn-code'),
  codeLanguage: $('code-lang'),
  codeBlock: $('btn-code-block'),
  link: $('btn-link'),
  image: $('btn-image'),
  imageInput: $('image-input'),

  taskQuickAdd: $('task-quick-add'),
  taskInput: $('task-input'),
  taskFilters: $('task-filters'),
  taskList: $('task-list'),
  taskCount: $('task-count'),

  snippetSearch: $('snippet-search'),
  snippetList: $('snippet-list'),
  snippetCount: $('snippet-count'),

  saveStatus: $('save-status'),
  stats: $('stats'),

  palette: $('palette'),
  paletteInput: $('palette-input'),
  paletteResults: $('palette-results'),

  settingsModal: $('settings-modal'),
  settingsClose: $('settings-close'),
  settingsTheme: $('settings-theme'),
  settingsSave: $('settings-save'),
  shortcutsReset: $('shortcuts-reset'),
  shortcutErrors: $('shortcut-errors'),

  toastContainer: $('toast-container')
}

const state = {
  settings: null,
  projects: [],
  notes: [],
  activeProject: 'All',
  active: null,
  text: '',
  revision: 0,
  dirty: false,
  savePromise: null,
  saveTimer: null,
  previewTimer: null,
  refreshTimer: null,
  renameTimer: null,
  renamePromise: null,
  mode: 'split',
  view: 'notes',
  noteFilter: '',
  tasks: [],
  taskFilter: 'open',
  snippets: [],
  snippetFilter: '',
  paletteItems: [],
  paletteActive: 0,
  paletteOpen: false,
  searchTimer: null,
  searchToken: 0,
  settingsOpen: false
}

let editor = null

/* ---------- Utilities ---------- */

function formatAccelerator(accelerator) {
  return String(accelerator || '')
    .replace(/CommandOrControl|CmdOrCtrl/g, 'Ctrl')
    .replace(/Control/g, 'Ctrl')
}

function updateHotkeyHint() {
  const accelerator = formatAccelerator(state.settings?.shortcuts?.toggleWindow || '')
  if (!accelerator) {
    elements.hotkeyHint.textContent = ''
    return
  }
  elements.hotkeyHint.innerHTML = ''
  for (const part of accelerator.split('+')) {
    const key = document.createElement('kbd')
    key.textContent = part
    elements.hotkeyHint.appendChild(key)
  }
}

function todayISO() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function formatDueDate(iso) {
  const [year, month, day] = String(iso).split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: year === new Date().getFullYear() ? undefined : 'numeric'
  })
}

function formatRelativeTime(ms) {
  if (!ms) return ''
  const diff = Math.max(0, Date.now() - ms)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return 'just now'
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`
  if (diff < day) return `${Math.floor(diff / hour)}h ago`
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div')
  toast.className = `toast ${type}`
  toast.textContent = message
  elements.toastContainer.appendChild(toast)
  setTimeout(() => toast.remove(), 3800)
}

function errorMessage(error) {
  return error?.message || String(error || 'Something went wrong')
}

function applyTheme(name) {
  const theme = THEMES.includes(name) ? name : 'paper'
  document.documentElement.dataset.theme = theme
}

function setSaveStatus(status) {
  elements.saveStatus.className = status
  const labels = { saved: 'Saved', saving: 'Saving…', unsaved: 'Unsaved', error: 'Save failed' }
  elements.saveStatus.lastChild.textContent = labels[status] || 'Saved'
}

function countWords(text) {
  const trimmed = String(text || '').trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

function updateStats() {
  const notes = state.notes.length
  const words = countWords(state.text)
  elements.stats.textContent = `${notes} note${notes === 1 ? '' : 's'} · ${words} word${
    words === 1 ? '' : 's'
  }`
  elements.noteCount.textContent = String(notes)
}

/* ---------- Autosave ---------- */

function markDirty() {
  state.dirty = true
  setSaveStatus('unsaved')
  clearTimeout(state.saveTimer)
  state.saveTimer = setTimeout(() => {
    flushSave()
  }, 500)
}

async function doSaveLoop() {
  while (state.dirty && state.active) {
    const path = state.active.path
    const text = state.text
    const revision = state.revision
    setSaveStatus('saving')
    try {
      await window.novit.notes.write(path, text)
    } catch (error) {
      state.dirty = true
      setSaveStatus('error')
      showToast(`Could not save: ${errorMessage(error)}`, 'error')
      return
    }
    if (state.revision === revision && state.active?.path === path) {
      state.dirty = false
      setSaveStatus('saved')
    }
  }
}

function flushSave() {
  clearTimeout(state.saveTimer)
  if (!state.active) {
    state.dirty = false
    return Promise.resolve()
  }
  if (state.savePromise) return state.savePromise
  state.savePromise = doSaveLoop().finally(() => {
    state.savePromise = null
  })
  return state.savePromise
}

/* ---------- Preview ---------- */

function schedulePreview() {
  clearTimeout(state.previewTimer)
  state.previewTimer = setTimeout(renderPreview, 180)
}

function renderPreview() {
  renderInto(elements.preview, state.text, state.active?.path || '')
  wirePreviewTasks()
}

function wirePreviewTasks() {
  const boxes = [...elements.preview.querySelectorAll('li input[type="checkbox"]')]
  if (boxes.length === 0) return
  const taskLines = scanTaskLines(state.text)
  if (boxes.length !== taskLines.length) return
  for (let index = 0; index < boxes.length; index++) {
    const box = boxes[index]
    const task = taskLines[index]
    box.disabled = false
    box.checked = task.checked
    box.closest('li')?.classList.toggle('task-done', task.checked)
    box.addEventListener('change', () => toggleTaskInEditor(task.index, box.checked))
  }
}

function toggleTaskInEditor(lineIndex, checked) {
  const line = editor.view.state.doc.line(lineIndex + 1)
  const next = setTaskLineChecked(line.text, checked)
  if (next === null) return
  editor.view.dispatch({ changes: { from: line.from, to: line.to, insert: next } })
}

function applyMode(mode, persist = false) {
  const next = ['edit', 'split', 'preview'].includes(mode) ? mode : 'split'
  state.mode = next
  elements.content.dataset.mode = next
  for (const tab of elements.tabs) {
    tab.classList.toggle('active', tab.dataset.mode === next)
  }
  elements.toolbar.classList.toggle('hidden', next === 'preview')
  if (next !== 'edit') renderPreview()
  if (next !== 'preview') {
    requestAnimationFrame(() => editor?.refresh())
  }
  if (persist && state.settings) {
    state.settings.editorMode = next
    window.novit.settings.update({ editorMode: next }).catch(() => {})
  }
}

/* ---------- Projects and notes ---------- */

function setActiveProject(project, persist = true) {
  state.activeProject = project
  renderProjects()
  renderNotes()
  if (persist && state.settings) {
    state.settings.lastProject = project
    window.novit.settings.update({ lastProject: project }).catch(() => {})
  }
}

function noteBelongsToView(note) {
  return state.activeProject === 'All' || note.project === state.activeProject
}

function renderProjects() {
  elements.projects.innerHTML = ''
  const counts = new Map()
  for (const note of state.notes) counts.set(note.project, (counts.get(note.project) || 0) + 1)

  const all = document.createElement('li')
  all.className = 'project-item' + (state.activeProject === 'All' ? ' active' : '')
  all.dataset.project = 'All'
  const allName = document.createElement('span')
  allName.className = 'project-name'
  allName.textContent = 'All notes'
  const allCount = document.createElement('span')
  allCount.className = 'project-count'
  allCount.textContent = String(state.notes.length)
  all.append(allName, allCount)
  all.addEventListener('click', () => setActiveProject('All'))
  elements.projects.appendChild(all)

  for (const project of state.projects) {
    const item = document.createElement('li')
    item.className = 'project-item' + (state.activeProject === project ? ' active' : '')
    item.dataset.project = project
    item.title = project === 'Inbox' ? 'Inbox' : 'Double-click to rename'

    const name = document.createElement('span')
    name.className = 'project-name'
    name.textContent = project
    const count = document.createElement('span')
    count.className = 'project-count'
    count.textContent = String(counts.get(project) || 0)
    item.append(name, count)

    if (project !== 'Inbox') {
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.className = 'project-delete'
      remove.textContent = '×'
      remove.title = 'Delete project (notes move to Inbox)'
      remove.addEventListener('click', (event) => {
        event.stopPropagation()
        deleteProject(project)
      })
      item.appendChild(remove)
      item.addEventListener('dblclick', (event) => {
        event.stopPropagation()
        renameProject(project)
      })
    }

    item.addEventListener('click', () => setActiveProject(project))
    elements.projects.appendChild(item)
  }
}

function renderNotes() {
  elements.noteList.innerHTML = ''
  const query = state.noteFilter.toLowerCase()
  const visible = state.notes.filter(
    (note) => noteBelongsToView(note) && note.title.toLowerCase().includes(query)
  )

  if (visible.length === 0) {
    const empty = document.createElement('li')
    empty.className = 'note-empty'
    empty.textContent = state.notes.length === 0 ? 'No notes yet. Create one below.' : 'No matches'
    elements.noteList.appendChild(empty)
    return
  }

  for (const note of visible) {
    const item = document.createElement('li')
    item.className = 'note-item' + (note.path === state.active?.path ? ' active' : '')
    item.title = note.project === 'All' ? note.title : `${note.title} — ${note.project}`

    const main = document.createElement('span')
    main.className = 'note-name'
    const title = document.createElement('span')
    title.className = 'note-title-line'
    title.textContent = note.title
    const sub = document.createElement('span')
    sub.className = 'note-sub'
    const meta = []
    if (state.activeProject === 'All') meta.push(note.project)
    const relative = formatRelativeTime(note.mtime)
    if (relative) meta.push(relative)
    sub.textContent = meta.join(' · ')
    main.append(title, sub)
    item.appendChild(main)

    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'note-delete'
    remove.textContent = '×'
    remove.title = 'Delete note'
    remove.addEventListener('click', (event) => {
      event.stopPropagation()
      deleteNote(note)
    })
    item.appendChild(remove)

    item.addEventListener('click', () => openNote(note.path))
    elements.noteList.appendChild(item)
  }
}

function renderProjectSelect() {
  elements.noteProject.innerHTML = ''
  if (!state.active) {
    elements.noteProject.disabled = true
    return
  }
  elements.noteProject.disabled = false
  for (const project of state.projects) {
    const option = document.createElement('option')
    option.value = project
    option.textContent = project
    elements.noteProject.appendChild(option)
  }
  elements.noteProject.value = state.active.project
}

async function refreshAll() {
  const [projects, notes] = await Promise.all([
    window.novit.projects.list(),
    window.novit.notes.list('All')
  ])
  state.projects = projects
  state.notes = notes
  if (state.activeProject !== 'All' && !projects.includes(state.activeProject)) {
    state.activeProject = 'All'
  }
  renderProjects()
  renderNotes()
  renderProjectSelect()
  updateStats()
}

async function refreshNotes() {
  state.notes = await window.novit.notes.list('All')
  renderProjects()
  renderNotes()
  renderProjectSelect()
  updateStats()
}

function firstVisibleNote() {
  const visible = state.notes.filter((note) => noteBelongsToView(note))
  return visible[0] || state.notes[0] || null
}

function runPendingRename() {
  clearTimeout(state.renameTimer)
  state.renameTimer = null
  if (state.renamePromise) return state.renamePromise
  const promise = renameActive()
  state.renamePromise = promise
  promise.finally(() => {
    if (state.renamePromise === promise) state.renamePromise = null
  })
  return promise
}

async function flushRename() {
  if (state.renameTimer || state.renamePromise) return runPendingRename()
}

function clearActiveNote() {
  clearTimeout(state.saveTimer)
  clearTimeout(state.renameTimer)
  state.dirty = false
  state.active = null
  state.text = ''
  state.revision += 1
  editor?.setNotePath('')
  editor?.setValue('')
  elements.noteTitle.value = ''
  elements.noteProject.innerHTML = ''
  elements.noteProject.disabled = true
  setSaveStatus('saved')
  updateStats()
  renderNotes()
  renderPreview()
}

async function openNote(path, line = null) {
  if (state.active?.path === path && line === null && state.view === 'notes') {
    editor.focus()
    return
  }
  await flushRename()
  await flushSave()
  let text
  try {
    text = await window.novit.notes.read(path)
  } catch (error) {
    showToast(`Could not open note: ${errorMessage(error)}`, 'error')
    return
  }
  let note = state.notes.find((entry) => entry.path === path)
  if (!note) {
    await refreshNotes()
    note = state.notes.find((entry) => entry.path === path)
  }
  state.active = note || {
    path,
    title: path.split('/').pop().replace(/\.md$/i, ''),
    project: path.split('/')[0],
    mtime: Date.now()
  }
  state.text = text
  state.revision += 1
  state.dirty = false
  if (state.activeProject !== 'All' && state.active.project !== state.activeProject) {
    state.activeProject = state.active.project
  }
  elements.noteTitle.value = state.active.title
  editor.setNotePath(state.active.path)
  editor.setValue(text)
  renderProjectSelect()
  renderNotes()
  renderProjects()
  updateStats()
  setSaveStatus('saved')
  if (state.view !== 'notes') switchView('notes', { skipFlush: true })
  if (state.mode !== 'edit') renderPreview()
  if (line) requestAnimationFrame(() => jumpToLine(editor.view, line))
  else editor.focus()
}

async function createNote() {
  try {
    await flushRename()
    await flushSave()
    const project =
      state.activeProject !== 'All'
        ? state.activeProject
        : state.projects.includes(state.settings?.lastProject)
          ? state.settings.lastProject
          : 'Inbox'
    const note = await window.novit.notes.create(project)
    await refreshAll()
    await openNote(note.path)
    elements.noteTitle.focus()
    elements.noteTitle.select()
  } catch (error) {
    showToast(`Could not create note: ${errorMessage(error)}`, 'error')
  }
}

async function deleteNote(note) {
  if (!window.confirm(`Delete "${note.title}"? This cannot be undone.`)) return
  try {
    await flushRename()
    if (state.active?.path === note.path) {
      clearTimeout(state.saveTimer)
      state.dirty = false
    }
    await window.novit.notes.delete(note.path)
    const wasActive = state.active?.path === note.path
    if (wasActive) {
      state.active = null
      state.text = ''
      editor.setNotePath('')
      editor.setValue('')
      elements.noteTitle.value = ''
    }
    await refreshAll()
    if (wasActive) {
      const next = firstVisibleNote()
      if (next) await openNote(next.path)
      else clearActiveNote()
    }
  } catch (error) {
    showToast(`Could not delete note: ${errorMessage(error)}`, 'error')
  }
}

async function renameActive() {
  if (!state.active) return
  const desired = elements.noteTitle.value.trim()
  if (!desired) {
    elements.noteTitle.value = state.active.title
    return
  }
  if (desired === state.active.title) return
  try {
    await flushSave()
    const note = await window.novit.notes.rename(state.active.path, desired)
    state.active = note
    elements.noteTitle.value = note.title
    renderProjectSelect()
    await refreshAll()
    renderNotes()
  } catch (error) {
    showToast(errorMessage(error), 'error')
    elements.noteTitle.value = state.active.title
  }
}

async function moveActiveToProject(project) {
  if (!state.active || project === state.active.project) return
  try {
    await flushRename()
    await flushSave()
    const moved = await window.novit.notes.move(state.active.path, project)
    state.active = moved
    state.activeProject = project
    if (state.settings) {
      state.settings.lastProject = project
      window.novit.settings.update({ lastProject: project }).catch(() => {})
    }
    await refreshAll()
    renderProjectSelect()
    renderNotes()
    showToast(`Moved to ${project}`, 'success')
  } catch (error) {
    showToast(`Could not move note: ${errorMessage(error)}`, 'error')
    renderProjectSelect()
  }
}

async function newProject() {
  const name = window.prompt('New project name:')
  if (!name || !name.trim()) return
  try {
    const created = await window.novit.projects.create(name.trim())
    await refreshAll()
    setActiveProject(created)
    showToast(`Project "${created}" created`, 'success')
  } catch (error) {
    showToast(errorMessage(error), 'error')
  }
}

async function renameProject(project) {
  const name = window.prompt(`Rename project "${project}" to:`, project)
  if (!name || !name.trim() || name.trim() === project) return
  try {
    await flushSave()
    const renamed = await window.novit.projects.rename(project, name.trim())
    if (state.active && state.active.path.startsWith(`${project}/`)) {
      state.active.path = `${renamed}/${state.active.path.slice(project.length + 1)}`
      state.active.project = renamed
    }
    if (state.activeProject === project) state.activeProject = renamed
    await refreshAll()
    renderProjectSelect()
    showToast(`Project renamed to "${renamed}"`, 'success')
  } catch (error) {
    showToast(errorMessage(error), 'error')
  }
}

async function deleteProject(project) {
  if (!window.confirm(`Delete project "${project}"?\n\nIts notes will be moved to Inbox.`)) return
  try {
    await flushSave()
    const moved = await window.novit.projects.delete(project)
    const activeMove = moved.find((entry) => entry.from === state.active?.path)
    if (activeMove) {
      state.active.path = activeMove.to
      state.active.project = 'Inbox'
    }
    if (state.activeProject === project) state.activeProject = 'Inbox'
    await refreshAll()
    renderProjectSelect()
    showToast(
      `Project deleted${moved.length ? `, ${moved.length} note(s) moved to Inbox` : ''}`,
      'success'
    )
  } catch (error) {
    showToast(errorMessage(error), 'error')
  }
}

/* ---------- Views ---------- */

async function switchView(view, { skipFlush = false } = {}) {
  if (!skipFlush) await flushSave()
  state.view = view
  for (const tab of elements.viewTabs) tab.classList.toggle('active', tab.dataset.view === view)
  elements.viewNotes.classList.toggle('hidden', view !== 'notes')
  elements.viewTasks.classList.toggle('hidden', view !== 'tasks')
  elements.viewSnippets.classList.toggle('hidden', view !== 'snippets')
  if (view === 'tasks') loadTasks()
  else if (view === 'snippets') loadSnippets()
  else requestAnimationFrame(() => editor?.refresh())
}

async function loadTasks() {
  try {
    state.tasks = await window.novit.tasks.list()
    renderTasks()
  } catch (error) {
    showToast(`Could not load tasks: ${errorMessage(error)}`, 'error')
  }
}

function renderTasks() {
  elements.taskList.innerHTML = ''
  const openCount = state.tasks.filter((task) => !task.checked).length
  elements.taskCount.textContent = `${openCount} open`

  const visible = state.tasks.filter((task) => {
    if (state.taskFilter === 'open') return !task.checked
    if (state.taskFilter === 'done') return task.checked
    return true
  })

  if (visible.length === 0) {
    const empty = document.createElement('li')
    empty.className = 'list-empty'
    empty.textContent =
      state.taskFilter === 'done'
        ? 'No completed tasks yet.'
        : 'No tasks yet. Add one above or write - [ ] in any note.'
    elements.taskList.appendChild(empty)
    return
  }

  const today = todayISO()
  for (const task of visible) {
    const item = document.createElement('li')
    item.className = `task-item${task.checked ? ' done' : ''}`

    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.className = 'task-check'
    checkbox.checked = task.checked
    checkbox.addEventListener('change', async () => {
      try {
        await flushSave()
        await window.novit.tasks.toggle(task.path, task.line, checkbox.checked)
        await loadTasks()
        if (state.active?.path === task.path) {
          const text = await window.novit.notes.read(task.path)
          state.text = text
          state.revision += 1
          state.dirty = false
          editor.setValue(text)
          if (state.mode !== 'edit') renderPreview()
          setSaveStatus('saved')
          updateStats()
        }
      } catch (error) {
        checkbox.checked = !checkbox.checked
        showToast(`Could not update task: ${errorMessage(error)}`, 'error')
      }
    })

    const main = document.createElement('div')
    main.className = 'task-main'
    const text = document.createElement('div')
    text.className = 'task-text'
    text.textContent = task.text || '(untitled task)'
    text.title = 'Open note at this task'
    text.addEventListener('click', () => openNoteAt(task.path, task.line))
    main.appendChild(text)

    const meta = document.createElement('div')
    meta.className = 'task-meta'
    const noteBadge = document.createElement('span')
    noteBadge.className = 'task-note'
    noteBadge.textContent = `${task.project} · ${task.title}`
    meta.appendChild(noteBadge)

    if (task.due) {
      const due = document.createElement('span')
      due.className = `task-badge due${task.due < today ? ' overdue' : ''}`
      due.textContent =
        task.due < today ? `overdue ${formatDueDate(task.due)}` : `due ${formatDueDate(task.due)}`
      meta.appendChild(due)
    }
    if (task.priority) {
      const priority = document.createElement('span')
      priority.className = `task-badge priority-${task.priority}`
      priority.textContent = task.priority
      meta.appendChild(priority)
    }
    for (const tag of task.tags || []) {
      const badge = document.createElement('span')
      badge.className = 'task-badge'
      badge.textContent = `#${tag}`
      meta.appendChild(badge)
    }

    main.appendChild(meta)
    item.append(checkbox, main)
    elements.taskList.appendChild(item)
  }
}

async function loadSnippets() {
  try {
    state.snippets = await window.novit.snippets.list()
    renderSnippets()
  } catch (error) {
    showToast(`Could not load snippets: ${errorMessage(error)}`, 'error')
  }
}

function renderSnippets() {
  elements.snippetList.innerHTML = ''
  const query = state.snippetFilter.toLowerCase()
  const visible = state.snippets.filter((snippet) => {
    if (!query) return true
    return (
      snippet.title.toLowerCase().includes(query) ||
      snippet.project.toLowerCase().includes(query) ||
      snippet.language.toLowerCase().includes(query) ||
      snippet.code.toLowerCase().includes(query)
    )
  })
  elements.snippetCount.textContent = `${visible.length} snippet${visible.length === 1 ? '' : 's'}`

  if (visible.length === 0) {
    const empty = document.createElement('li')
    empty.className = 'list-empty'
    empty.textContent = 'No fenced code blocks found yet. Add one in any note.'
    elements.snippetList.appendChild(empty)
    return
  }

  for (const snippet of visible) {
    const item = document.createElement('li')
    item.className = 'snippet-item'

    const head = document.createElement('div')
    head.className = 'snippet-head'
    const language = document.createElement('span')
    language.className = 'snippet-lang'
    language.textContent = snippet.language
    const source = document.createElement('span')
    source.className = 'snippet-source'
    source.textContent = `${snippet.title} · ${snippet.project} · line ${snippet.line}`
    const actions = document.createElement('div')
    actions.className = 'snippet-actions'

    const copy = document.createElement('button')
    copy.type = 'button'
    copy.textContent = 'Copy'
    copy.addEventListener('click', async () => {
      await copyText(snippet.code)
      copy.textContent = 'Copied'
      setTimeout(() => {
        copy.textContent = 'Copy'
      }, 1200)
    })

    const open = document.createElement('button')
    open.type = 'button'
    open.textContent = 'Open'
    open.addEventListener('click', () => openNoteAt(snippet.path, snippet.line))

    actions.append(copy, open)
    head.append(language, source, actions)

    const code = document.createElement('pre')
    code.className = 'snippet-code'
    code.textContent = snippet.code

    item.append(head, code)
    elements.snippetList.appendChild(item)
  }
}

async function openNoteAt(path, line) {
  await openNote(path, line)
  switchView('notes', { skipFlush: true })
}

/* ---------- Command palette ---------- */

function buildCommands() {
  return [
    {
      label: 'New note',
      hint: 'Ctrl+N',
      action: () => createNote()
    },
    {
      label: 'Quick capture',
      hint: formatAccelerator(state.settings?.shortcuts?.quickCapture),
      action: () => window.novit.capture.open('note')
    },
    {
      label: 'Quick task',
      hint: formatAccelerator(state.settings?.shortcuts?.quickTask),
      action: () => window.novit.capture.open('task')
    },
    { label: 'New project', hint: 'Project', action: () => newProject() },
    { label: 'Go to notes', hint: 'View', action: () => switchView('notes') },
    { label: 'Go to tasks', hint: 'View', action: () => switchView('tasks') },
    { label: 'Go to snippets', hint: 'View', action: () => switchView('snippets') },
    {
      label: `Cycle theme (${THEMES[(THEMES.indexOf(state.settings?.theme || 'paper') + 1) % THEMES.length]})`,
      hint: 'Theme',
      action: () => cycleTheme()
    },
    {
      label: 'Toggle always on top',
      hint: 'Pin',
      action: () => elements.pinButton.click()
    },
    { label: 'Open settings', hint: 'Ctrl+,', action: () => openSettings() }
  ]
}

function paletteNoteItem(note, hint = 'Note', subtitle = '') {
  return {
    label: note.title,
    subtitle: subtitle || note.project,
    hint,
    action: () => openNoteAt(note.path)
  }
}

function showPaletteItems(items) {
  state.paletteItems = items
  if (state.paletteActive >= items.length) state.paletteActive = 0
  elements.paletteResults.innerHTML = ''
  if (items.length === 0) {
    const empty = document.createElement('li')
    empty.className = 'palette-empty'
    empty.textContent = 'No matches'
    elements.paletteResults.appendChild(empty)
    return
  }
  items.forEach((item, index) => {
    const li = document.createElement('li')
    li.className = 'palette-item' + (index === state.paletteActive ? ' active' : '')

    const main = document.createElement('div')
    main.className = 'palette-main'
    const label = document.createElement('div')
    label.className = 'palette-label'
    label.textContent = item.label
    main.appendChild(label)
    if (item.subtitle) {
      const subtitle = document.createElement('div')
      subtitle.className = 'palette-sub'
      subtitle.textContent = item.subtitle
      main.appendChild(subtitle)
    }

    const hint = document.createElement('span')
    hint.className = 'palette-hint'
    hint.textContent = item.hint || ''

    li.append(main, hint)
    li.addEventListener('mousedown', (event) => {
      event.preventDefault()
      runPaletteItem(item)
    })
    li.addEventListener('mousemove', () => {
      if (state.paletteActive === index) return
      state.paletteActive = index
      showPaletteItems(state.paletteItems)
    })
    elements.paletteResults.appendChild(li)
  })
}

function runPaletteItem(item) {
  closePalette()
  item.action()
}

function paletteQuery(value) {
  const raw = value
  const commandMode = raw.startsWith('>')
  const query = (commandMode ? raw.slice(1) : raw).trim().toLowerCase()
  const commands = buildCommands()
    .filter((command) => !query || command.label.toLowerCase().includes(query))
    .map((command) => ({ ...command, hint: command.hint || 'Command', isCommand: true }))

  if (commandMode) {
    showPaletteItems(commands)
    return
  }

  if (!query) {
    const recent = state.notes
      .filter((note) => noteBelongsToView(note))
      .slice(0, 8)
      .map((note) => paletteNoteItem(note))
    showPaletteItems([...commands.slice(0, 5), ...recent])
    return
  }

  showPaletteItems(commands)
  clearTimeout(state.searchTimer)
  const token = ++state.searchToken
  state.searchTimer = setTimeout(async () => {
    try {
      const results = await window.novit.search.query(query)
      if (!state.paletteOpen || token !== state.searchToken) return
      const noteItems = results.map((result) => ({
        label: result.title,
        subtitle: `${result.project} · ${result.snippet || ''}`,
        hint: 'Note',
        action: () => openNoteAt(result.path, result.line)
      }))
      showPaletteItems([...commands, ...noteItems])
    } catch (error) {
      showToast(`Search failed: ${errorMessage(error)}`, 'error')
    }
  }, 70)
}

function openPalette(initial = '') {
  state.paletteOpen = true
  state.paletteActive = 0
  elements.palette.classList.remove('hidden')
  elements.paletteInput.value = initial
  paletteQuery(initial)
  elements.paletteInput.focus()
  elements.paletteInput.select()
}

function closePalette() {
  state.paletteOpen = false
  state.paletteActive = 0
  elements.palette.classList.add('hidden')
  editor?.focus()
}

/* ---------- Settings ---------- */

function renderThemeSwatches() {
  const current = state.settings?.theme || 'paper'
  elements.settingsTheme.innerHTML = ''
  for (const theme of THEMES) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `theme-swatch${theme === current ? ' active' : ''}`
    button.dataset.theme = theme
    button.setAttribute('role', 'radio')
    button.setAttribute('aria-checked', String(theme === current))
    button.title = THEME_LABELS[theme]

    const chip = document.createElement('span')
    chip.className = 'theme-chip'
    const label = document.createElement('span')
    label.className = 'theme-name'
    label.textContent = THEME_LABELS[theme]
    button.append(chip, label)

    button.addEventListener('click', async () => {
      applyTheme(theme)
      if (state.settings) state.settings.theme = theme
      for (const swatch of elements.settingsTheme.children) {
        const active = swatch.dataset.theme === theme
        swatch.classList.toggle('active', active)
        swatch.setAttribute('aria-checked', String(active))
      }
      await window.novit.settings.update({ theme }).catch(() => {})
    })

    elements.settingsTheme.appendChild(button)
  }
}

function openSettings() {
  if (!state.settings) return
  state.settingsOpen = true
  renderThemeSwatches()
  elements.shortcutErrors.textContent = ''
  for (const key of SHORTCUT_KEYS) {
    const input = $(`shortcut-${key}`)
    const accelerator = state.settings.shortcuts[key] || ''
    input.dataset.accel = accelerator
    input.value = formatAccelerator(accelerator)
  }
  elements.settingsModal.classList.remove('hidden')
  elements.settingsTheme.querySelector('.active')?.focus()
}

function closeSettings() {
  state.settingsOpen = false
  elements.settingsModal.classList.add('hidden')
  editor?.focus()
}

function acceleratorFromEvent(event) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return null
  const parts = []
  if (event.ctrlKey || event.metaKey) parts.push('CommandOrControl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')

  let key = event.key
  if (key === ' ') key = 'Space'
  else if (key === 'Escape' || key === 'Tab') return null
  else if (key.length === 1) key = key.toUpperCase()
  else key = key.charAt(0).toUpperCase() + key.slice(1)

  if (parts.length === 0 && !/^F\d{1,2}$/.test(key)) return null
  return [...parts, key].join('+')
}

function wireShortcutInputs() {
  for (const key of SHORTCUT_KEYS) {
    const input = $(`shortcut-${key}`)
    input.addEventListener('focus', () => input.classList.add('recording'))
    input.addEventListener('blur', () => input.classList.remove('recording'))
    input.addEventListener('keydown', (event) => {
      event.preventDefault()
      if (event.key === 'Backspace' || event.key === 'Delete') {
        input.dataset.accel = ''
        input.value = ''
        return
      }
      if (event.key === 'Escape') {
        input.blur()
        return
      }
      const accelerator = acceleratorFromEvent(event)
      if (!accelerator) return
      input.dataset.accel = accelerator
      input.value = formatAccelerator(accelerator)
      elements.shortcutErrors.textContent = ''
    })
  }
}

async function saveShortcuts() {
  const shortcuts = {}
  for (const key of SHORTCUT_KEYS) {
    const input = $(`shortcut-${key}`)
    shortcuts[key] = input.dataset.accel || ''
  }
  try {
    const result = await window.novit.settings.updateShortcuts(shortcuts)
    state.settings = result.settings
    updateHotkeyHint()
    if (result.failures.length > 0) {
      elements.shortcutErrors.textContent = result.failures
        .map((failure) => `${failure.accelerator}: ${failure.message}`)
        .join(' ')
      showToast('Some shortcuts could not be registered.', 'error')
      return
    }
    closeSettings()
    showToast('Settings saved', 'success')
  } catch (error) {
    elements.shortcutErrors.textContent = errorMessage(error)
  }
}

function resetShortcutFields() {
  for (const key of SHORTCUT_KEYS) {
    const input = $(`shortcut-${key}`)
    input.dataset.accel = DEFAULT_SHORTCUTS[key]
    input.value = formatAccelerator(DEFAULT_SHORTCUTS[key])
  }
  elements.shortcutErrors.textContent = ''
}

async function cycleTheme() {
  const current = state.settings?.theme || 'paper'
  const next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length]
  applyTheme(next)
  if (state.settings) state.settings.theme = next
  if (state.settingsOpen) renderThemeSwatches()
  await window.novit.settings.update({ theme: next }).catch(() => {})
}

/* ---------- Images ---------- */

const IMAGE_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/bmp': 'bmp'
}

function isImageFile(file) {
  if (!file) return false
  if (
    String(file.type || '')
      .toLowerCase()
      .startsWith('image/')
  )
    return true
  return /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(String(file.name || ''))
}

function imageFileAlt(file) {
  const stem = String(file.name || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
  if (!stem || /^(image|pasted image|clipboard|screenshot|blob|untitled)$/i.test(stem)) return ''
  return stem
}

function imageFileAttachmentName(file) {
  if (file.name) return file.name
  const extension = IMAGE_EXT[String(file.type || '').toLowerCase()] || 'png'
  return `pasted-image.${extension}`
}

function dataImagesFromHtml(html) {
  if (!html || !/<img[\s>]/i.test(html)) return []
  let parsed
  try {
    parsed = new DOMParser().parseFromString(html, 'text/html')
  } catch {
    return []
  }
  const sources = []
  for (const image of parsed.querySelectorAll('img')) {
    const source = image.getAttribute('src') || ''
    if (/^data:image\//i.test(source)) sources.push(source)
    const srcset = image.getAttribute('srcset') || ''
    for (const candidate of srcset.split(',')) {
      const url = candidate.trim().split(/\s+/)[0]
      if (/^data:image\//i.test(url)) sources.push(url)
    }
  }
  return sources
}

function dataImageToFile(source, index) {
  const match = /^data:(image\/[a-z0-9.+-]+)(;base64)?,([\s\S]*)$/i.exec(
    String(source || '').trim()
  )
  if (!match) return null
  const mime = match[1].toLowerCase()
  const extension = IMAGE_EXT[mime]
  if (!extension) return null

  let bytes
  try {
    if (match[2]) {
      const binary = atob(match[3].replace(/\s+/g, ''))
      bytes = new Uint8Array(binary.length)
      for (let position = 0; position < binary.length; position += 1) {
        bytes[position] = binary.charCodeAt(position)
      }
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(match[3]))
    }
  } catch {
    return null
  }
  if (bytes.length === 0) return null
  return new File([bytes], `pasted-image-${index + 1}.${extension}`, { type: mime })
}

/**
 * Real clipboard payloads differ per platform: screenshots usually arrive as
 * file items, while browser/Office copies can only expose a data URL in HTML.
 */
function collectTransferImages(dataTransfer) {
  const files = []
  const sources = []

  const items = dataTransfer?.items
  if (items) {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index]
      if (item?.kind !== 'file' || !isImageFile({ type: item.type })) continue
      const file = item.getAsFile()
      if (file) files.push(file)
    }
  }

  if (files.length === 0 && dataTransfer?.files) {
    for (const file of dataTransfer.files) {
      if (isImageFile(file)) files.push(file)
    }
  }

  if (files.length === 0) {
    sources.push(...dataImagesFromHtml(dataTransfer?.getData('text/html') || ''))
    const plain = (dataTransfer?.getData('text/plain') || '').trim()
    if (/^data:image\//i.test(plain)) sources.push(plain)
  }

  return { files, sources: [...new Set(sources)] }
}

async function uploadImages(files) {
  if (!state.active) {
    showToast('Open a note before attaching an image.', 'error')
    return
  }
  const images = [...files].filter(isImageFile)
  if (images.length === 0) return

  let added = 0
  for (const file of images) {
    try {
      const data = await file.arrayBuffer()
      const result = await window.novit.attachments.save({
        notePath: state.active.path,
        name: imageFileAttachmentName(file),
        mime: file.type,
        data
      })
      insertImageBlock(editor.view, imageFileAlt(file), result.path)
      added += 1
    } catch (error) {
      showToast(`Could not attach image: ${errorMessage(error)}`, 'error')
    }
  }
  if (added > 0) showToast(added === 1 ? 'Image added' : `${added} images added`, 'success')
}

function handlePaste(event) {
  if (!state.active) return
  const data = event.clipboardData
  if (!data) return

  const { files, sources } = collectTransferImages(data)
  if (files.length === 0 && sources.length === 0) return

  event.preventDefault()
  event.stopPropagation()

  const decoded = sources.map(dataImageToFile).filter(Boolean)
  const images = [...files, ...decoded]
  if (images.length === 0) {
    showToast('Could not read the pasted image. Try copying the image again.', 'error')
    return
  }
  uploadImages(images)
}

function handleDrop(event) {
  if (!state.active) return
  const data = event.dataTransfer
  if (!data) return

  const { files } = collectTransferImages(data)
  if (files.length === 0) return

  event.preventDefault()
  event.stopPropagation()
  uploadImages(files)
}

/* ---------- Event wiring ---------- */

function wireToolbar() {
  elements.toolbar.addEventListener('mousedown', (event) => {
    if (event.target.closest('button')) event.preventDefault()
  })

  elements.bold.addEventListener('click', () => wrapSelection(editor.view, '**'))
  elements.italic.addEventListener('click', () => wrapSelection(editor.view, '*'))
  elements.strike.addEventListener('click', () => wrapSelection(editor.view, '~~'))
  elements.h1.addEventListener('click', () => toggleHeading(editor.view, 1))
  elements.h2.addEventListener('click', () => toggleHeading(editor.view, 2))
  elements.h3.addEventListener('click', () => toggleHeading(editor.view, 3))
  elements.ul.addEventListener('click', () => toggleBulletList(editor.view))
  elements.ol.addEventListener('click', () => toggleOrderedList(editor.view))
  elements.task.addEventListener('click', () => toggleTask(editor.view))
  elements.quote.addEventListener('click', () => toggleQuote(editor.view))
  elements.inlineCode.addEventListener('click', () => wrapSelection(editor.view, '`', '`', 'code'))
  elements.codeBlock.addEventListener('click', () =>
    insertCodeBlock(editor.view, elements.codeLanguage.value || '')
  )
  elements.link.addEventListener('click', () => {
    const url = window.prompt('Link URL:', 'https://')
    if (!url) return
    insertLink(editor.view, url)
  })
  elements.image.addEventListener('click', () => elements.imageInput.click())
  elements.imageInput.addEventListener('change', async () => {
    await uploadImages(elements.imageInput.files)
    elements.imageInput.value = ''
  })
}

function wireStaticEvents() {
  for (const tab of elements.viewTabs) {
    tab.addEventListener('click', () => switchView(tab.dataset.view))
  }

  for (const tab of elements.tabs) {
    tab.addEventListener('click', () => applyMode(tab.dataset.mode, true))
  }

  elements.newNote.addEventListener('click', createNote)
  elements.newProject.addEventListener('click', newProject)
  elements.noteSearch.addEventListener('input', () => {
    state.noteFilter = elements.noteSearch.value
    renderNotes()
  })
  elements.noteTitle.addEventListener('input', () => {
    clearTimeout(state.renameTimer)
    state.renameTimer = setTimeout(() => {
      state.renameTimer = null
      runPendingRename()
    }, 700)
  })
  elements.noteTitle.addEventListener('blur', () => {
    if (!elements.noteTitle.value.trim() && state.active) {
      clearTimeout(state.renameTimer)
      state.renameTimer = null
      elements.noteTitle.value = state.active.title
      return
    }
    if (state.renameTimer) runPendingRename()
  })
  elements.noteTitle.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      runPendingRename()
      editor?.focus()
    } else if (event.key === 'Escape' && state.active) {
      event.preventDefault()
      clearTimeout(state.renameTimer)
      state.renameTimer = null
      elements.noteTitle.value = state.active.title
      editor?.focus()
    }
  })
  elements.noteProject.addEventListener('change', () =>
    moveActiveToProject(elements.noteProject.value)
  )

  elements.searchButton.addEventListener('click', () => openPalette())
  elements.themeButton.addEventListener('click', cycleTheme)
  elements.settingsButton.addEventListener('click', openSettings)
  elements.pinButton.addEventListener('click', async () => {
    const pinned = await window.novit.window.toggleAlwaysOnTop()
    elements.pinButton.classList.toggle('active', pinned)
  })
  elements.maximizeButton.addEventListener('click', async () => {
    const maximized = await window.novit.window.toggleMaximize()
    elements.maximizeButton.classList.toggle('maximized', maximized)
  })
  elements.minimizeButton.addEventListener('click', () => window.novit.window.minimize())
  elements.hideButton.addEventListener('click', async () => {
    await flushSave()
    window.novit.window.hide()
  })

  elements.taskQuickAdd.addEventListener('submit', async (event) => {
    event.preventDefault()
    const text = elements.taskInput.value.trim()
    if (!text) return
    try {
      await window.novit.tasks.quickAdd(text)
      elements.taskInput.value = ''
      await loadTasks()
      showToast('Task added', 'success')
    } catch (error) {
      showToast(`Could not add task: ${errorMessage(error)}`, 'error')
    }
  })

  for (const button of elements.taskFilters.querySelectorAll('.filter')) {
    button.addEventListener('click', () => {
      state.taskFilter = button.dataset.filter
      for (const other of elements.taskFilters.querySelectorAll('.filter')) {
        other.classList.toggle('active', other === button)
      }
      renderTasks()
    })
  }

  elements.snippetSearch.addEventListener('input', () => {
    state.snippetFilter = elements.snippetSearch.value
    renderSnippets()
  })

  elements.paletteInput.addEventListener('input', () => paletteQuery(elements.paletteInput.value))
  elements.paletteInput.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (state.paletteItems.length === 0) return
      state.paletteActive = (state.paletteActive + 1) % state.paletteItems.length
      showPaletteItems(state.paletteItems)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (state.paletteItems.length === 0) return
      state.paletteActive =
        (state.paletteActive - 1 + state.paletteItems.length) % state.paletteItems.length
      showPaletteItems(state.paletteItems)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const item = state.paletteItems[state.paletteActive]
      if (item) runPaletteItem(item)
    } else if (event.key === 'Escape') {
      closePalette()
    }
  })
  elements.palette.addEventListener('mousedown', (event) => {
    if (event.target === elements.palette) closePalette()
  })

  elements.settingsClose.addEventListener('click', closeSettings)
  elements.settingsSave.addEventListener('click', saveShortcuts)
  elements.shortcutsReset.addEventListener('click', resetShortcutFields)
  elements.settingsModal.addEventListener('mousedown', (event) => {
    if (event.target === elements.settingsModal) closeSettings()
  })

  elements.editorHost.addEventListener('paste', handlePaste, true)
  elements.editorHost.addEventListener('drop', handleDrop, true)

  elements.preview.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]')
    if (!link) return
    const href = link.getAttribute('href') || ''

    if (link.dataset.external === 'true' || /^https?:\/\//i.test(href)) {
      event.preventDefault()
      window.novit.window.openExternal(href)
      return
    }

    if (!href || href.startsWith('#')) return
    event.preventDefault()

    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return
    if (!/\.md(?:[#?].*)?$/i.test(href)) {
      showToast('Only Markdown note links can be opened inside Novit.', 'error')
      return
    }

    const target = resolveRelativePath(state.active?.path || '', href)
    if (!target) return
    const note = state.notes.find((entry) => entry.path.toLowerCase() === target.toLowerCase())
    if (note) openNoteAt(note.path)
    else showToast(`Note not found: ${target}`, 'error')
  })

  editor = createEditor(elements.editorHost, {
    value: '',
    onChange: (text) => {
      state.text = text
      state.revision += 1
      updateStats()
      markDirty()
      if (state.mode !== 'edit') schedulePreview()
    }
  })

  wireToolbar()
  wireShortcutInputs()
}

function wireKeyboard() {
  window.addEventListener(
    'keydown',
    (event) => {
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (state.paletteOpen) closePalette()
        else openPalette()
      } else if (mod && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        createNote()
      } else if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault()
        flushSave()
        showToast('Saved', 'success')
      } else if (mod && event.key === ',') {
        event.preventDefault()
        openSettings()
      } else if (event.key === 'Escape') {
        if (state.paletteOpen) closePalette()
        else if (state.settingsOpen) closeSettings()
      }
    },
    true
  )
}

function wireAppEvents() {
  window.novit.onNewNoteRequested(() => {
    switchView('notes', { skipFlush: true })
    createNote()
  })
  window.novit.onOpenSearch(() => openPalette())
  window.novit.onOpenSettings(() => openSettings())
  window.novit.onAlwaysOnTopChanged((pinned) =>
    elements.pinButton.classList.toggle('active', pinned)
  )
  window.novit.onMaximizedChanged((maximized) =>
    elements.maximizeButton.classList.toggle('maximized', maximized)
  )
  window.novit.onShortcutsStatus((failures) => {
    for (const failure of failures || []) {
      showToast(`${failure.accelerator}: ${failure.message}`, 'error')
    }
  })
  window.novit.onNotesChanged(() => {
    clearTimeout(state.refreshTimer)
    state.refreshTimer = setTimeout(async () => {
      try {
        await refreshNotes()
        if (state.view === 'tasks') await loadTasks()
        if (state.view === 'snippets') await loadSnippets()
      } catch (error) {
        console.error(error)
      }
    }, 180)
  })

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushSave()
  })
  window.addEventListener('blur', () => flushSave())
}

async function init() {
  wireStaticEvents()
  wireKeyboard()
  wireAppEvents()

  state.settings = await window.novit.settings.get()

  if (!THEMES.includes(state.settings.theme)) {
    state.settings.theme = 'paper'
    await window.novit.settings.update({ theme: 'paper' }).catch(() => {})
  }

  // Carry the v1 theme choice over once, then let settings.json own the theme.
  const legacyTheme = localStorage.getItem('novit:theme')
  if (!localStorage.getItem('novit:themeMigratedV2')) {
    if (legacyTheme && THEMES.includes(legacyTheme)) {
      state.settings.theme = legacyTheme
      await window.novit.settings.update({ theme: legacyTheme }).catch(() => {})
    }
    localStorage.setItem('novit:themeMigratedV2', '1')
  }

  applyTheme(state.settings.theme)
  updateHotkeyHint()

  const pinned = await window.novit.window.isAlwaysOnTop().catch(() => false)
  elements.pinButton.classList.toggle('active', pinned)

  await refreshAll()

  if (state.settings.lastProject && typeof state.settings.lastProject === 'string') {
    if (
      state.settings.lastProject === 'All' ||
      state.projects.includes(state.settings.lastProject)
    ) {
      state.activeProject = state.settings.lastProject
      renderProjects()
      renderNotes()
    }
  }

  applyMode(state.settings.editorMode || 'split')

  const first = firstVisibleNote()
  if (first) await openNote(first.path)
  else {
    clearActiveNote()
    editor.focus()
  }

  const failures = await window.novit.settings.shortcutStatus().catch(() => [])
  for (const failure of failures || []) {
    showToast(`${failure.accelerator}: ${failure.message}`, 'error')
  }
}

init().catch((error) => {
  console.error(error)
  showToast(`Novit failed to start: ${errorMessage(error)}`, 'error')
})
