import { protocol } from 'electron'
import { dirname, extname, join, posix, resolve, sep } from 'path'
import { mkdir, readFile, writeFile } from 'fs/promises'
import { randomUUID } from 'crypto'
import { normalizeRel, workspaceRoot } from './notes'

const MIME_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/bmp': '.bmp'
}

const EXT_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp'
}

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024

export function registerMediaScheme() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'novit-media',
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
    }
  ])
}

export function installMediaProtocol() {
  protocol.handle('novit-media', async (request) => {
    try {
      const url = new URL(request.url)
      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '')
      const root = workspaceRoot()
      const full = resolve(root, rel)
      if (!rel || (full !== root && !full.startsWith(root + sep))) {
        return new Response('Forbidden', { status: 403 })
      }
      const data = await readFile(full)
      const type = EXT_MIME[extname(full).toLowerCase()] || 'application/octet-stream'
      return new Response(data, {
        headers: { 'Content-Type': type, 'Cache-Control': 'no-cache' }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

export async function saveAttachment({ notePath, name, mime, data }) {
  if (!data) throw new Error('No image data received')
  const buffer = Buffer.from(data)
  if (buffer.length === 0) throw new Error('The image is empty')
  if (buffer.length > MAX_ATTACHMENT_BYTES) throw new Error('Images must be smaller than 25 MB')

  const mimeType = String(mime || '').toLowerCase()
  let extension = MIME_EXT[mimeType]
  if (!extension) {
    const fromName = extname(String(name || '')).toLowerCase()
    if (EXT_MIME[fromName]) extension = fromName === '.jpeg' ? '.jpg' : fromName
  }
  if (!extension) throw new Error('Only PNG, JPEG, GIF, WebP, AVIF and BMP images are supported')

  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const rel = `.attachments/${year}/${month}/${randomUUID()}${extension}`
  const full = join(workspaceRoot(), ...rel.split('/'))
  await mkdir(dirname(full), { recursive: true })
  await writeFile(full, buffer)

  const noteDirectory = posix.dirname(normalizeRel(notePath || 'Inbox/untitled.md'))
  const markdownPath = posix.relative(noteDirectory, rel) || rel
  return { path: markdownPath, workspacePath: rel, size: buffer.length }
}
