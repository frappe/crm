import { Text } from '@codemirror/state'
import {
  getCopyName,
  getDiagnostics,
  getLoadError,
  getProblemNote,
  getRecordSourceLoader,
  getSaveStatus,
  moveName,
  withPriorities,
} from '@/components/PageScripts/pageScripts'

describe('Page scripts dialog: order and priority', () => {
  it('moves a script to the top or the bottom', () => {
    expect(moveName(['a', 'b', 'c'], 'c', 'top')).toEqual(['c', 'a', 'b'])
    expect(moveName(['a', 'b', 'c'], 'a', 'bottom')).toEqual(['b', 'c', 'a'])
  })

  it('numbers rows as reorder_scripts does: the top row wins with the highest priority', () => {
    const rows = withPriorities([{ name: 'a' }, { name: 'b' }, { name: 'c' }])
    expect(rows.map((row) => [row.name, row.priority])).toEqual([
      ['a', 30],
      ['b', 20],
      ['c', 10],
    ])
  })

  it('the page runs rows lowest priority first, so the top row runs last and wins', () => {
    const rows = withPriorities([
      { name: 'top' },
      { name: 'middle' },
      { name: 'bottom' },
    ])
    const runOrder = [...rows].sort((a, b) => a.priority - b.priority)
    expect(runOrder.map((row) => row.name)).toEqual(['bottom', 'middle', 'top'])
  })
})

describe('Page scripts dialog: load errors', () => {
  const problem = (values) => ({
    level: 'error',
    path: '',
    script: 'X',
    ...values,
  })

  it('names why the page skipped a script', () => {
    const syntax = problem({
      code: 'syntax',
      message: "could not load: Unexpected token '}'",
    })
    expect(getLoadError('X', [syntax])).toBe("Unexpected token '}'")
    const shape = problem({
      code: 'wrong_shape',
      message: 'The default export must be an object',
    })
    expect(getLoadError('X', [shape])).toBe(
      'The default export must be an object',
    )
  })

  it('leaves out problems of a script that loaded', () => {
    const unknownTab = problem({
      code: 'unknown_name',
      path: 'tabs.email',
      message: 'no tab email',
    })
    const warning = problem({ level: 'warning', code: 'syntax', message: 'x' })
    expect(getLoadError('X', [unknownTab, warning])).toBeNull()
  })
})

describe('Page scripts dialog: editor', () => {
  it('gives a copy a name no row has', () => {
    expect(getCopyName('Tabs', ['Tabs'])).toBe('Tabs (copy)')
    expect(getCopyName('Tabs', ['Tabs', 'Tabs (copy)'])).toBe('Tabs (copy 2)')
  })

  it('says what blocks a save', () => {
    const error = { level: 'error', message: 'e' }
    const warning = { level: 'warning', message: 'w' }
    expect(getProblemNote([warning])).toBe('')
    expect(getProblemNote([error, warning])).toBe(
      'Fix 1 error to save. Warnings do not block saving.',
    )
    expect(getProblemNote([error, error])).toBe('Fix 2 errors to save.')
  })

  it('marks the lines problems name, a line past the end on the last', () => {
    const doc = Text.of(['export default {', '  tabs: {},', '}'])
    const marks = getDiagnostics(doc, [
      { level: 'error', message: 'e', line: 2 },
      { level: 'warning', message: 'w', line: 9 },
      { level: 'error', message: 'no line' },
    ])
    expect(marks).toEqual([
      { from: 17, to: 28, severity: 'error', message: 'e' },
      { from: 29, to: 30, severity: 'warning', message: 'w' },
    ])
  })

  it("finds CRM's own record file by doctype", () => {
    const loader = () => 'source'
    const sources = {
      '../../../../crm/crm_pages/doctypes/crm_lead/record.js': loader,
    }
    expect(getRecordSourceLoader('CRM Lead', sources)).toBe(loader)
    expect(getRecordSourceLoader('CRM Task', sources)).toBeNull()
  })
})

describe('Page scripts dialog: saving on its own', () => {
  const state = (values) => ({
    saving: false,
    pending: false,
    failed: '',
    hasName: true,
    hasErrors: false,
    ...values,
  })

  it('says Saved when nothing waits, and Saving… while a change waits or goes', () => {
    expect(getSaveStatus(state())).toEqual({ text: 'Saved' })
    expect(getSaveStatus(state({ pending: true }))).toEqual({ text: 'Saving…' })
    expect(getSaveStatus(state({ saving: true }))).toEqual({ text: 'Saving…' })
  })

  it('says why a change does not save: errors, no name, or the server refused', () => {
    expect(getSaveStatus(state({ pending: true, hasErrors: true }))).toEqual({
      text: 'Not saved: fix the errors',
      error: true,
    })
    expect(getSaveStatus(state({ pending: true, hasName: false }))).toEqual({
      text: 'Not saved: add a name',
    })
    expect(getSaveStatus(state({ failed: 'Name taken' }))).toEqual({
      text: 'Not saved: Name taken',
      error: true,
    })
  })
})
