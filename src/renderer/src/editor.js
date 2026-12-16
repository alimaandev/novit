import { EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  WidgetType,
  keymap,
  drawSelection,
  dropCursor,
  highlightSpecialChars,
  placeholder
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, LanguageDescription, syntaxHighlighting } from '@codemirror/language'
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { json } from '@codemirror/lang-json'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { sql } from '@codemirror/lang-sql'
import { tags } from '@lezer/highlight'
import { imageMarkdown, mediaUrl, resolveRelativePath } from './markdown.js'

const codeLanguages = [
  LanguageDescription.of({
    name: 'JavaScript',
    alias: ['js', 'jsx'],
    extensions: ['js', 'jsx'],
    load: () => Promise.resolve(javascript({ jsx: true }))
  }),
  LanguageDescription.of({
    name: 'TypeScript',
    alias: ['ts', 'tsx'],
    extensions: ['ts', 'tsx'],
    load: () => Promise.resolve(javascript({ jsx: true, typescript: true }))
  }),
  LanguageDescription.of({
    name: 'Python',
    alias: ['py'],
    extensions: ['py'],
    load: () => Promise.resolve(python())
  }),
  LanguageDescription.of({
    name: 'JSON',
    extensions: ['json'],
    load: () => Promise.resolve(json())
  }),
  LanguageDescription.of({
    name: 'CSS',
    extensions: ['css'],
    load: () => Promise.resolve(css())
  }),
  LanguageDescription.of({
    name: 'HTML',
    extensions: ['html', 'htm'],
    load: () => Promise.resolve(html())
  }),
  LanguageDescription.of({
    name: 'SQL',
    extensions: ['sql'],
    load: () => Promise.resolve(sql())
  })
]

const highlightStyle = HighlightStyle.define([
  { tag: tags.heading1, color: 'var(--text)', fontWeight: '650', fontSize: '1.45em' },
  { tag: tags.heading2, color: 'var(--text)', fontWeight: '650', fontSize: '1.25em' },
  {
    tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6],
    color: 'var(--text)',
    fontWeight: '620',
    fontSize: '1.1em'
  },
  { tag: tags.strong, color: 'var(--text)', fontWeight: '650' },
  { tag: tags.emphasis, color: 'var(--text)', fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through', color: 'var(--text-3)' },
  { tag: tags.link, color: 'var(--accent)' },
  { tag: tags.url, color: 'var(--accent)' },
  { tag: tags.monospace, color: 'var(--syntax-title)' },
  { tag: [tags.keyword, tags.operator], color: 'var(--accent)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--syntax-string)' },
  { tag: [tags.comment, tags.quote], color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--syntax-number)' },
  { tag: tags.processingInstruction, color: 'var(--text-3)' },
  { tag: tags.contentSeparator, color: 'var(--accent)' }
])

const editorTheme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: 'transparent', color: 'var(--text)' },
    '.cm-scroller': {
      fontFamily: 'var(--font-sans)',
      fontSize: '15px',
      lineHeight: '1.75',
      overflow: 'auto'
    },
    '.cm-content': {
      padding: '18px 0 120px',
      caretColor: 'var(--accent)',
      minHeight: '100%'
    },
    '.cm-line': { padding: '0' },
    '.cm-gutters': { display: 'none' },
    '&.cm-focused': { outline: 'none' },
    '.cm-activeLine': { backgroundColor: 'transparent' },
    '.cm-selectionBackground, ::selection': {
      backgroundColor: 'var(--selection) !important'
    },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
    '.cm-placeholder': { color: 'var(--text-3)' },
    '.cm-panels': { backgroundColor: 'var(--surface)', color: 'var(--text)' },
    '.cm-tooltip': {
      backgroundColor: 'var(--surface)',
      border: '1px solid var(--border)',
      borderRadius: '8px',
      boxShadow: 'var(--shadow-md)',
      color: 'var(--text)'
    }
  },
  { dark: false }
)

/* ---------- Inline images ----------
   Standalone Markdown image lines are replaced by a rendered figure while
   the selection is elsewhere. Moving the cursor onto the line (or clicking
   the figure) reveals the raw Markdown so it stays fully editable. */

const IMAGE_LINE_RE =
  /^\s*!\[([^\]]*)\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)\s*$/

const notePathEffect = StateEffect.define()

const notePathField = StateField.define({
  create: () => '',
  update(path, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(notePathEffect)) return effect.value || ''
    }
    return path
  }
})

class InlineImageWidget extends WidgetType {
  constructor(source, alt, workspacePath, anchor) {
    super()
    this.source = source
    this.alt = alt
    this.workspacePath = workspacePath
    this.anchor = anchor
  }

  eq(other) {
    return (
      other.source === this.source &&
      other.alt === this.alt &&
      other.workspacePath === this.workspacePath
    )
  }

  toDOM(view) {
    const figure = document.createElement('figure')
    figure.className = 'cm-inline-image'
    figure.title = 'Click to edit this image in Markdown'

    const frame = document.createElement('div')
    frame.className = 'cm-inline-image-frame'

    const image = document.createElement('img')
    image.src = mediaUrl(this.workspacePath)
    image.alt = this.alt
    image.decoding = 'async'
    image.draggable = false
    image.addEventListener('load', () => {
      figure.classList.add('is-loaded')
      view.requestMeasure()
    })
    image.addEventListener('error', () => {
      figure.classList.add('is-broken')
      view.requestMeasure()
    })

    const missing = document.createElement('div')
    missing.className = 'cm-inline-image-missing'
    const missingTitle = document.createElement('span')
    missingTitle.textContent = 'Image not found'
    const missingPath = document.createElement('code')
    missingPath.textContent = this.source
    missing.append(missingTitle, missingPath)

    frame.append(image, missing)

    const caption = document.createElement('figcaption')
    caption.className = 'cm-inline-image-caption'
    const label = document.createElement('span')
    label.className = 'cm-inline-image-label'
    label.textContent = this.alt || 'Image'
    const hint = document.createElement('span')
    hint.className = 'cm-inline-image-hint'
    hint.textContent = 'Click to edit source'
    caption.append(label, hint)

    figure.append(frame, caption)

    figure.addEventListener('mousedown', (event) => {
      event.preventDefault()
      view.dispatch({
        selection: { anchor: this.anchor },
        scrollIntoView: true
      })
      view.focus()
    })

    return figure
  }

  ignoreEvent() {
    return false
  }
}

function buildImageDecorations(state) {
  const builder = new RangeSetBuilder()
  const notePath = state.field(notePathField, false) || ''
  const { doc, selection } = state

  for (let number = 1; number <= doc.lines; number++) {
    const line = doc.line(number)
    const match = IMAGE_LINE_RE.exec(line.text)
    if (!match) continue

    // Keep the source visible on lines the cursor or selection touches.
    const touched = selection.ranges.some((range) => range.from <= line.to && range.to >= line.from)
    if (touched) continue

    const source = match[2] ?? match[3]
    const workspacePath = resolveRelativePath(notePath, source)
    if (!workspacePath) continue

    builder.add(
      line.from,
      line.to,
      Decoration.replace({
        block: true,
        widget: new InlineImageWidget(source, match[1].trim(), workspacePath, line.from)
      })
    )
  }

  return builder.finish()
}

const inlineImagesField = StateField.define({
  create: (state) => buildImageDecorations(state),
  update(decorations, transaction) {
    if (
      transaction.docChanged ||
      transaction.selection ||
      transaction.effects.some((effect) => effect.is(notePathEffect))
    ) {
      return buildImageDecorations(transaction.state)
    }
    return decorations
  },
  provide: (field) => EditorView.decorations.from(field)
})

function continueMarkdownList(view) {
  const { state } = view
  const selection = state.selection.main
  if (!selection.empty) return false
  const line = state.doc.lineAt(selection.head)
  const before = line.text.slice(0, selection.head - line.from)
  const match = before.match(/^(\s*)([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/)
  if (!match) return false
  const indent = match[1]
  const marker = match[2]
  const nextMarker = /^\d+\.$/.test(marker) ? `${parseInt(marker, 10) + 1}.` : marker
  const task = match[3] ? '[ ] ' : ''
  const insertion = `\n${indent}${nextMarker} ${task}`
  view.dispatch({
    changes: { from: selection.head, insert: insertion },
    selection: { anchor: selection.head + insertion.length },
    scrollIntoView: true
  })
  return true
}

export function wrapSelection(view, before, after = before, placeholderText = 'text') {
  const { from, to } = view.state.selection.main
  const selected = view.state.sliceDoc(from, to)
  const content = selected || placeholderText
  const insert = `${before}${content}${after}`
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + before.length, head: from + before.length + content.length },
    scrollIntoView: true
  })
  view.focus()
  return true
}

export function insertLink(view, url) {
  const { from, to } = view.state.selection.main
  const selected = view.state.sliceDoc(from, to) || 'link text'
  const insert = `[${selected}](${url})`
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + 1, head: from + 1 + selected.length },
    scrollIntoView: true
  })
  view.focus()
  return true
}

/**
 * Insert an image as its own paragraph and park the cursor on the following
 * line, so the inline image widget is visible immediately.
 */
export function insertImageBlock(view, alt, path, { focus = true } = {}) {
  const { state } = view
  const selection = state.selection.main
  const line = state.doc.lineAt(selection.from)
  const after = state.sliceDoc(selection.to)
  const lead = selection.from === line.from ? '' : '\n\n'
  const tail = after === '' ? '\n' : after.startsWith('\n') ? '' : '\n\n'
  const markdown = imageMarkdown(alt, path)
  const insert = `${lead}${markdown}${tail}`
  const anchor = selection.from + lead.length + markdown.length + 1

  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor },
    scrollIntoView: true
  })
  if (focus) view.focus()
  return true
}

export function insertText(view, text) {
  const selection = view.state.selection.main
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert: text },
    selection: { anchor: selection.from + text.length },
    scrollIntoView: true
  })
  view.focus()
  return true
}

export function insertCodeBlock(view, language = '') {
  const { state } = view
  const { from, to } = state.selection.main
  const selected = state.sliceDoc(from, to)
  const prefix = from > 0 && state.sliceDoc(from - 1, from) !== '\n' ? '\n' : ''
  const suffix = to < state.doc.length && state.sliceDoc(to, to + 1) !== '\n' ? '\n' : ''
  const fence = '```'
  const block = `${prefix}${fence}${language}\n${selected}\n${fence}${suffix}`
  const cursor = from + prefix.length + fence.length + language.length + 1
  view.dispatch({
    changes: { from, to, insert: block },
    selection: selected ? { anchor: from + block.length } : { anchor: cursor },
    scrollIntoView: true
  })
  view.focus()
  return true
}

function changeLines(view, transform) {
  const { state } = view
  const selection = state.selection.main
  const start = state.doc.lineAt(selection.from)
  const end = state.doc.lineAt(selection.to)
  const changes = []
  for (let number = start.number; number <= end.number; number++) {
    const line = state.doc.line(number)
    const next = transform(line.text, number)
    if (next !== null && next !== line.text) {
      changes.push({ from: line.from, to: line.to, insert: next })
    }
  }
  if (changes.length > 0) view.dispatch({ changes, scrollIntoView: true })
  view.focus()
}

function stripIndent(text) {
  return text.match(/^\s*/)[0]
}

export function toggleHeading(view, level) {
  const prefix = `${'#'.repeat(level)} `
  const { state } = view
  const selection = state.selection.main
  const start = state.doc.lineAt(selection.from)
  const end = state.doc.lineAt(selection.to)
  const lines = []
  for (let number = start.number; number <= end.number; number++) lines.push(state.doc.line(number))
  const meaningful = lines.filter((line) => line.text.trim())
  const allSet = meaningful.length > 0 && meaningful.every((line) => line.text.startsWith(prefix))
  changeLines(view, (text) => {
    if (!text.trim()) return text
    const stripped = text.replace(/^\s*#{1,6}\s+/, '')
    if (allSet) return stripped
    return `${stripIndent(text)}${prefix}${stripped.trimStart()}`
  })
}

export function toggleBulletList(view) {
  changeLines(view, (text) => {
    if (!text.trim()) return text
    if (/^\s*[-*+]\s+/.test(text)) return text.replace(/^(\s*)[-*+]\s+/, '$1')
    return `${stripIndent(text)}- ${text.trimStart()}`
  })
}

export function toggleOrderedList(view) {
  changeLines(view, (text) => {
    if (!text.trim()) return text
    if (/^\s*\d+\.\s+/.test(text)) return text.replace(/^(\s*)\d+\.\s+/, '$1')
    return `${stripIndent(text)}1. ${text.trimStart()}`
  })
}

export function toggleQuote(view) {
  changeLines(view, (text) => {
    if (!text.trim()) return text
    if (/^\s*>\s?/.test(text)) return text.replace(/^(\s*)>\s?/, '$1')
    return `${stripIndent(text)}> ${text.trimStart()}`
  })
}

export function toggleTask(view) {
  changeLines(view, (text) => {
    if (!text.trim()) return text
    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(text)) {
      return text.replace(/^(\s*[-*+]\s+)\[[ xX]\]\s+/, '$1')
    }
    const stripped = text.replace(/^\s*[-*+]\s+/, '')
    return `${stripIndent(text)}- [ ] ${stripped.trimStart()}`
  })
}

export function jumpToLine(view, lineNumber) {
  const line = view.state.doc.line(
    Math.max(1, Math.min(Number(lineNumber) || 1, view.state.doc.lines))
  )
  view.dispatch({
    selection: { anchor: line.from },
    effects: EditorView.scrollIntoView(line.from, { y: 'center' })
  })
  view.focus()
}

export function createEditor(parent, { value = '', onChange } = {}) {
  let suppressChange = false
  let changeHandler = onChange

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: value,
      extensions: [
        highlightSpecialChars(),
        history(),
        drawSelection(),
        dropCursor(),
        EditorState.tabSize.of(2),
        EditorView.lineWrapping,
        placeholder('Start typing…'),
        notePathField,
        inlineImagesField,
        markdown({ base: markdownLanguage, codeLanguages }),
        syntaxHighlighting(highlightStyle),
        editorTheme,
        keymap.of([
          { key: 'Enter', run: continueMarkdownList },
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !suppressChange && changeHandler) {
            changeHandler(update.state.doc.toString())
          }
        })
      ]
    })
  })

  const getValue = () => view.state.doc.toString()

  return {
    view,
    getValue,
    setValue(text) {
      const next = String(text ?? '')
      if (next === getValue()) return
      suppressChange = true
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: next }
      })
      suppressChange = false
    },
    setNotePath(path) {
      const next = String(path || '')
      if (view.state.field(notePathField) === next) return
      view.dispatch({ effects: notePathEffect.of(next) })
      view.requestMeasure()
    },
    focus() {
      view.focus()
    },
    refresh() {
      view.requestMeasure()
    },
    onChange(handler) {
      changeHandler = handler
    }
  }
}
