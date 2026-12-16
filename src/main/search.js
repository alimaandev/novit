import MiniSearch from 'minisearch'
import { getNoteMeta, listNotes, readNote } from './notes'

const cache = new Map()

let mini = createIndex()
let ready = false
let building = null
let opChain = Promise.resolve()

function createIndex() {
  return new MiniSearch({
    idField: 'path',
    fields: ['title', 'body', 'project'],
    storeFields: ['title', 'body', 'project', 'path', 'mtime'],
    autoVacuum: true
  })
}

function putDoc(doc) {
  if (mini.has(doc.path)) mini.discard(doc.path)
  mini.add(doc)
  cache.set(doc.path, doc)
}

function dropDoc(path) {
  if (mini.has(path)) mini.discard(path)
  cache.delete(path)
}

async function doBuild() {
  const notes = await listNotes('All')
  const next = createIndex()
  const entries = []
  for (const note of notes) {
    try {
      const body = await readNote(note.path)
      entries.push({ ...note, body })
    } catch {
      // note disappeared while indexing
    }
  }
  next.addAll(entries)
  mini = next
  cache.clear()
  for (const entry of entries) cache.set(entry.path, entry)
  ready = true
}

export async function ensureIndex() {
  if (ready) return
  if (!building) {
    building = doBuild().finally(() => {
      building = null
    })
  }
  await building
}

export function getDocs() {
  return cache
}

function enqueue(task) {
  opChain = opChain.then(task).catch((err) => {
    console.error('Search index update failed:', err)
  })
  return opChain
}

export function reindexPath(rel) {
  return enqueue(async () => {
    await ensureIndex()
    const path = String(rel).replace(/\\/g, '/')
    try {
      const meta = await getNoteMeta(path)
      const body = await readNote(path)
      putDoc({ ...meta, body })
    } catch {
      dropDoc(path)
    }
  })
}

export function removePath(rel) {
  return enqueue(async () => {
    await ensureIndex()
    dropDoc(String(rel).replace(/\\/g, '/'))
  })
}

export function reindexAll() {
  return enqueue(async () => {
    ready = false
    await ensureIndex()
  })
}

export async function query(text) {
  const q = String(text || '').trim()
  if (!q) return []
  await ensureIndex()
  await opChain
  const results = mini.search(q, {
    prefix: true,
    fuzzy: 0.2,
    combineWith: 'AND',
    boost: { title: 3, project: 1.5 },
    maxFuzzy: 1
  })
  return results.slice(0, 30).map((result) => {
    const doc = cache.get(result.path)
    const body = doc?.body || ''
    const { snippet, line } = makeSnippet(body, q)
    return {
      path: result.path,
      title: result.title || result.path,
      project: result.project || 'Inbox',
      mtime: result.mtime || 0,
      score: result.score,
      snippet,
      line
    }
  })
}

function makeSnippet(body, query) {
  if (!body) return { snippet: '', line: 1 }
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term && !term.startsWith('-'))
  const haystack = body.toLowerCase()
  let index = -1
  for (const term of terms) {
    index = haystack.indexOf(term)
    if (index >= 0) break
  }
  if (index < 0) {
    return { snippet: body.replace(/\s+/g, ' ').trim().slice(0, 140), line: 1 }
  }
  const line = body.slice(0, index).split('\n').length
  const start = Math.max(0, index - 60)
  const end = Math.min(body.length, index + 120)
  let snippet = body.slice(start, end).replace(/\s+/g, ' ').trim()
  if (start > 0) snippet = `…${snippet}`
  if (end < body.length) snippet = `${snippet}…`
  return { snippet, line }
}
