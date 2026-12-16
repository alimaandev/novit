import { globalShortcut } from 'electron'

export const SHORTCUT_ACTIONS = ['toggleWindow', 'quickCapture', 'quickTask', 'search']

export function registerShortcuts(shortcuts, handlers) {
  globalShortcut.unregisterAll()
  const failures = []

  for (const action of SHORTCUT_ACTIONS) {
    const accelerator = shortcuts?.[action]
    const handler = handlers?.[action]
    if (!accelerator || !handler) continue
    try {
      const registered = globalShortcut.register(accelerator, handler)
      if (!registered) {
        failures.push({
          action,
          accelerator,
          message: 'This shortcut is already in use by another application.'
        })
      }
    } catch (err) {
      failures.push({ action, accelerator, message: err?.message || 'Invalid shortcut' })
    }
  }

  return failures
}

export function unregisterShortcuts() {
  globalShortcut.unregisterAll()
}
