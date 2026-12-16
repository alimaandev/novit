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
