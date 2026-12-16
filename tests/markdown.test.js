import { describe, expect, it } from 'vitest'
import { imageMarkdown, mediaUrl, resolveRelativePath } from '../src/renderer/src/markdown.js'

describe('resolveRelativePath', () => {
  it('resolves attachment paths against the note folder', () => {
    expect(resolveRelativePath('Inbox/Note.md', '../.attachments/2026/12/a.png')).toBe(
      '.attachments/2026/12/a.png'
    )
    expect(resolveRelativePath('Work/Sub/Note.md', 'img/a.png')).toBe('Work/Sub/img/a.png')
    expect(resolveRelativePath('Note.md', './cover.png')).toBe('cover.png')
  })

  it('decodes URL-encoded paths and drops query strings and fragments', () => {
    expect(resolveRelativePath('Inbox/Note.md', 'My%20Image.png?size=large#preview')).toBe(
      'Inbox/My Image.png'
    )
    expect(resolveRelativePath('Inbox/Note.md', 'folder\\image.png')).toBe('Inbox/folder/image.png')
  })

  it('normalizes parent segments without escaping the workspace root', () => {
    expect(resolveRelativePath('Inbox/Note.md', '../../outside.png')).toBe('outside.png')
    expect(resolveRelativePath('Inbox/Note.md', '../../../escape.png')).toBe('escape.png')
  })

  it('rejects absolute paths and URLs', () => {
    expect(resolveRelativePath('Inbox/Note.md', '/absolute.png')).toBeNull()
    expect(resolveRelativePath('Inbox/Note.md', 'https://example.com/image.png')).toBeNull()
    expect(resolveRelativePath('Inbox/Note.md', 'data:image/png;base64,abc')).toBeNull()
    expect(resolveRelativePath('Inbox/Note.md', '')).toBeNull()
  })
})

describe('mediaUrl', () => {
  it('encodes each path segment for the custom protocol', () => {
    expect(mediaUrl('.attachments/2026/12/image 1.png')).toBe(
      'novit-media://asset/.attachments/2026/12/image%201.png'
    )
    expect(mediaUrl('Work/Notes/hello#world.png')).toBe(
      'novit-media://asset/Work/Notes/hello%23world.png'
    )
  })
})

describe('imageMarkdown', () => {
  it('keeps ordinary attachment paths terse', () => {
    expect(imageMarkdown('dot', '../.attachments/2026/12/a.png')).toBe(
      '![dot](../.attachments/2026/12/a.png)'
    )
    expect(imageMarkdown('', 'image.png')).toBe('![](image.png)')
  })

  it('wraps paths containing spaces or parentheses in angle brackets', () => {
    expect(imageMarkdown('cover', 'assets/cover (1).png')).toBe('![cover](<assets/cover (1).png>)')
    expect(imageMarkdown('shot', 'assets/my shot.png')).toBe('![shot](<assets/my shot.png>)')
  })

  it('flattens brackets and newlines in alt text', () => {
    expect(imageMarkdown('a [b]\nc', 'image.png')).toBe('![a b c](image.png)')
    expect(imageMarkdown('   ', 'image.png')).toBe('![](image.png)')
  })
})
