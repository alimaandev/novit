import { describe, expect, it } from 'vitest'
import {
  isFenceLine,
  scanTaskLines,
  setTaskLineChecked,
  taskLineChecked
} from '../src/shared/tasks.js'

describe('scanTaskLines', () => {
  it('parses bullets, checked state, due dates, priority and tags', () => {
    const tasks = scanTaskLines(
      [
        '- [ ] Finish migration due:2026-12-15 !high #launch',
        '* [x] Read the old notes',
        '+ [X] Third task #smoke #docs'
      ].join('\n')
    )

    expect(tasks).toHaveLength(3)
    expect(tasks[0]).toMatchObject({
      index: 0,
      line: 1,
      checked: false,
      text: 'Finish migration',
      due: '2026-12-15',
      priority: 'high',
      tags: ['launch']
    })
    expect(tasks[1]).toMatchObject({
      index: 1,
      line: 2,
      checked: true,
      text: 'Read the old notes',
      due: null,
      priority: null,
      tags: []
    })
    expect(tasks[2]).toMatchObject({
      checked: true,
      text: 'Third task',
      tags: ['smoke', 'docs']
    })
  })

  it('supports indented tasks and normalizes medium priority', () => {
    const tasks = scanTaskLines('   - [ ] Nested item due:2026-01-02 !medium')
    expect(tasks).toHaveLength(1)
    expect(tasks[0].priority).toBe('med')
    expect(tasks[0].line).toBe(1)
  })

  it('leaves similar metadata tokens inside the body untouched', () => {
    const tasks = scanTaskLines('- [ ] Read due-diligence notes and email about #tagged')
    expect(tasks[0].text).toBe('Read due-diligence notes and email about')
    expect(tasks[0].due).toBeNull()
    expect(tasks[0].priority).toBeNull()
    expect(tasks[0].tags).toEqual(['tagged'])
  })

  it('ignores task syntax inside fenced code blocks', () => {
    const tasks = scanTaskLines(
      [
        '```md',
        '- [ ] Not a real task',
        '```',
        '- [ ] Real task',
        '~~~',
        '- [ ] Also hidden',
        '~~~',
        '- [x] Another real task'
      ].join('\n')
    )

    expect(tasks.map((task) => task.text)).toEqual(['Real task', 'Another real task'])
  })

  it('keeps fences balanced per marker', () => {
    const tasks = scanTaskLines(
      ['```', '- [ ] hidden', '~~~', '- [ ] still hidden', '```', '- [ ] visible'].join('\n')
    )
    expect(tasks.map((task) => task.text)).toEqual(['visible'])
  })

  it('ignores non-task lines and malformed dates', () => {
    const tasks = scanTaskLines(
      ['# Heading', '- [ ]', 'plain text', '- [ ] Bad date due:2026-1-5', '- [] bad box'].join('\n')
    )

    expect(tasks).toHaveLength(1)
    expect(tasks[0].text).toBe('Bad date due:2026-1-5')
    expect(tasks[0].due).toBeNull()
  })

  it('returns no tasks for empty or invalid input', () => {
    expect(scanTaskLines('')).toEqual([])
    expect(scanTaskLines(null)).toEqual([])
    expect(scanTaskLines(undefined)).toEqual([])
  })
})

describe('fence helpers', () => {
  it('detects backtick and tilde fences', () => {
    expect(isFenceLine('```js')).toBe(true)
    expect(isFenceLine('  ~~~~')).toBe(true)
    expect(isFenceLine('`inline`')).toBe(false)
    expect(isFenceLine('plain')).toBe(false)
  })
})

describe('task line helpers', () => {
  it('reads checked state and returns null for other lines', () => {
    expect(taskLineChecked('- [ ] todo')).toBe(false)
    expect(taskLineChecked('- [X] done')).toBe(true)
    expect(taskLineChecked('not a task')).toBeNull()
  })

  it('rewrites checked state while preserving indentation and metadata', () => {
    expect(setTaskLineChecked('  * [ ] Do it due:2026-12-15 !high', true)).toBe(
      '  * [x] Do it due:2026-12-15 !high'
    )
    expect(setTaskLineChecked('+ [x] Done #tag', false)).toBe('+ [ ] Done #tag')
    expect(setTaskLineChecked('plain', true)).toBeNull()
  })
})
