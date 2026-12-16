// Shared Markdown task scanning used by the main process and the renderer.
// Kept free of Node/Electron APIs so both sides can import it.

const TASK_RE = /^(\s*)([-*+])\s+\[([ xX])\]\s+(.*)$/

export function isFenceLine(line) {
  return /^\s*(`{3,}|~{3,})/.test(line)
}

export function scanTaskLines(text) {
  const tasks = []
  if (typeof text !== 'string' || !text) return tasks

  let fence = null
  const lines = text.split('\n')
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/)
    if (fenceMatch) {
      const marker = fenceMatch[1][0]
      if (!fence) fence = marker
      else if (fence === marker) fence = null
      continue
    }
    if (fence) continue

    const match = line.match(TASK_RE)
    if (!match) continue

    let body = match[4]
    const dueMatch = body.match(/\bdue:(\d{4}-\d{2}-\d{2})\b/i)
    const priorityMatch = body.match(/(?:^|\s)!(high|med|medium|low)\b/i)
    const tags = [...body.matchAll(/(?:^|\s)#([\w-]+)/g)].map((m) => m[1])

    const due = dueMatch ? dueMatch[1] : null
    let priority = priorityMatch ? priorityMatch[1].toLowerCase() : null
    if (priority === 'medium') priority = 'med'

    body = body
      .replace(/\bdue:\d{4}-\d{2}-\d{2}\b/gi, '')
      .replace(/(?:^|\s)!(high|med|medium|low)\b/gi, ' ')
      .replace(/(?:^|\s)#[\w-]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()

    tasks.push({
      index,
      line: index + 1,
      checked: match[3].toLowerCase() === 'x',
      text: body,
      due,
      priority,
      tags
    })
  }
  return tasks
}

export function taskLineChecked(line) {
  const match = String(line).match(TASK_RE)
  return match ? match[3].toLowerCase() === 'x' : null
}

export function setTaskLineChecked(line, checked) {
  const match = String(line).match(TASK_RE)
  if (!match) return null
  return `${match[1]}${match[2]} [${checked ? 'x' : ' '}] ${match[4]}`
}
