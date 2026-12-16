const $ = (id) => document.getElementById(id)

const modeBadge = $('capture-mode')
const closeButton = $('capture-close')
const input = $('capture-input')
const projectSelect = $('capture-project')
const hint = $('capture-hint')

let mode = 'note'
let saving = false

function applyTheme(name) {
  document.documentElement.dataset.theme = name || 'paper'
}

async function refreshTheme() {
  try {
    const settings = await window.novit.settings.get()
    applyTheme(settings.theme)
  } catch (error) {
    console.error('Could not load theme:', error)
  }
}

function updateMode(nextMode) {
  mode = nextMode === 'task' ? 'task' : 'note'
  modeBadge.textContent = mode === 'task' ? 'Task' : 'Note'
  input.placeholder = mode === 'task' ? 'Add a quick task…' : 'Jot it down…'
  projectSelect.classList.toggle('hidden', mode === 'task')
  hint.classList.remove('error')
  hint.textContent =
    mode === 'task'
      ? 'Adds to Inbox/Tasks · Enter to save · Esc to close'
      : 'Enter to save · Shift+Enter for a new line · Esc to close'
}

function resetHint() {
  hint.classList.remove('error')
  hint.textContent =
    mode === 'task'
      ? 'Adds to Inbox/Tasks · Enter to save · Esc to close'
      : 'Enter to save · Shift+Enter for a new line · Esc to close'
}

function showError(message) {
  hint.classList.add('error')
  hint.textContent = message
  setTimeout(resetHint, 3500)
}

function openCapture(nextMode) {
  updateMode(nextMode)
  input.value = ''
  saving = false
  requestAnimationFrame(() => input.focus())
}

function hideCapture() {
  input.value = ''
  window.novit.window.hide()
}

async function saveCapture() {
  const text = input.value.trim()
  if (!text || saving) return
  saving = true
  const previousHint = hint.textContent
  hint.textContent = 'Saving…'
  try {
    await window.novit.capture.save({
      text,
      project: projectSelect.value || 'Inbox',
      mode
    })
    input.value = ''
    saving = false
    window.novit.window.hide()
  } catch (error) {
    saving = false
    hint.textContent = previousHint
    showError(error?.message || 'Could not save')
  }
}

async function loadProjects(preferred) {
  try {
    const projects = await window.novit.projects.list()
    projectSelect.innerHTML = ''
    for (const project of projects) {
      const option = document.createElement('option')
      option.value = project
      option.textContent = project
      projectSelect.appendChild(option)
    }
    const target = projects.includes(preferred) ? preferred : 'Inbox'
    projectSelect.value = target
  } catch (error) {
    console.error('Could not load capture projects:', error)
  }
}

async function init() {
  let preferred = 'Inbox'
  try {
    const settings = await window.novit.settings.get()
    preferred = settings.captureProject || 'Inbox'
    applyTheme(settings.theme)
  } catch (error) {
    console.error('Could not load capture settings:', error)
  }
  await loadProjects(preferred)

  window.novit.onCaptureOpen(({ mode: nextMode }) => {
    openCapture(nextMode)
    refreshTheme()
    loadProjects(projectSelect.value || preferred)
  })

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      hideCapture()
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      saveCapture()
    }
  })

  closeButton.addEventListener('click', hideCapture)
  input.focus()
}

init()
