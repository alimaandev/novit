import { Marked } from 'marked'
import { markedHighlight } from 'marked-highlight'
import hljs from 'highlight.js/lib/common'

const marked = new Marked(
  markedHighlight({
    langPrefix: 'hljs language-',
    highlight(code, lang) {
      const language = lang && hljs.getLanguage(lang) ? lang : 'plaintext'
      try {
        return hljs.highlight(code, { language }).value
      } catch {
        return code
      }
    }
  })
)
marked.use({ gfm: true, breaks: true })

export function renderMarkdown(text) {
  return marked.parse(String(text || ''))
}

export function resolveRelativePath(notePath, source) {
  if (!source) return null
  let clean = String(source).split('#')[0].split('?')[0].replace(/\\/g, '/')
  try {
    clean = decodeURIComponent(clean)
  } catch {
    // Keep the raw path when it contains a malformed escape.
  }
  if (!clean || clean.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(clean)) return null
  const stack = String(notePath || '')
    .split('/')
    .slice(0, -1)
  for (const part of clean.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') stack.pop()
    else stack.push(part)
  }
  return stack.join('/')
}

export function mediaUrl(workspacePath) {
  return `novit-media://asset/${String(workspacePath)
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')}`
}

export function imageMarkdown(alt, path) {
  const label = String(alt || '')
    .replace(/\[|\]|\r|\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const target = /[\s()<>]/.test(path)
    ? `<${String(path).replace(/</g, '%3C').replace(/>/g, '%3E')}>`
    : path
  return `![${label}](${target})`
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

function enhanceCodeBlocks(container) {
  for (const pre of container.querySelectorAll('pre')) {
    if (pre.parentElement?.classList.contains('code-block')) continue
    const code = pre.querySelector('code')
    if (!code) continue

    const wrapper = document.createElement('div')
    wrapper.className = 'code-block'

    const bar = document.createElement('div')
    bar.className = 'code-bar'

    const language =
      [...code.classList].find((name) => name.startsWith('language-'))?.slice(9) || 'text'
    const label = document.createElement('span')
    label.className = 'code-lang'
    label.textContent = language

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'code-copy'
    button.textContent = 'Copy'
    button.addEventListener('click', async () => {
      await copyText(code.textContent || '')
      button.textContent = 'Copied'
      button.classList.add('copied')
      setTimeout(() => {
        button.textContent = 'Copy'
        button.classList.remove('copied')
      }, 1200)
    })

    bar.append(label, button)
    pre.replaceWith(wrapper)
    wrapper.append(bar, pre)
  }
}

export function renderInto(preview, text, notePath) {
  if (!String(text || '').trim()) {
    preview.innerHTML =
      '<p class="preview-empty">Nothing to preview yet — start writing in Edit.</p>'
    return
  }

  const container = document.createElement('div')
  container.innerHTML = renderMarkdown(text)

  for (const image of container.querySelectorAll('img')) {
    const source = image.getAttribute('src')
    if (!source || /^(https?:|data:|novit-media:)/i.test(source)) continue
    const resolved = resolveRelativePath(notePath, source)
    if (!resolved) continue
    image.setAttribute('src', mediaUrl(resolved))
    image.setAttribute('loading', 'lazy')
    image.setAttribute('decoding', 'async')
  }

  enhanceCodeBlocks(container)

  for (const link of container.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href')
    if (/^https?:\/\//i.test(href)) {
      link.dataset.external = 'true'
    }
  }

  preview.replaceChildren(...container.childNodes)
}
