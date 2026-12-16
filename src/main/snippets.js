import * as search from './search'

export async function listSnippets() {
  await search.ensureIndex()
  const snippets = []

  for (const doc of search.getDocs().values()) {
    const lines = doc.body.split('\n')
    let fence = null
    let language = ''
    let startLine = 0
    let buffer = []

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]
      const match = line.match(/^\s*(`{3,}|~{3,})\s*([A-Za-z0-9_+.#-]*)\s*$/)
      if (match) {
        if (!fence) {
          fence = match[1][0]
          language = match[2] || 'text'
          startLine = index + 1
          buffer = []
        } else if (match[1][0] === fence) {
          const code = buffer.join('\n')
          if (code.trim()) {
            snippets.push({
              path: doc.path,
              title: doc.title,
              project: doc.project,
              line: startLine,
              language: language || 'text',
              code,
              mtime: doc.mtime
            })
          }
          fence = null
          language = ''
          buffer = []
        }
        continue
      }

      if (fence) buffer.push(line)
    }
  }

  return snippets.sort((a, b) => b.mtime - a.mtime)
}
