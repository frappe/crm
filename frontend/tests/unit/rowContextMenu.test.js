import { layoutBulkActions, getBulkOptions } from '@/utils/bulkLayout'
import {
  getCellOptions,
  getRowContextMenu,
  getSelectionCellOptions,
  isSelectionMenu,
  keepsBrowserMenu,
} from '@/utils/rowContextMenu'

const noop = () => {}
const action = (key, label) => ({ key, label, onClick: noop })

// as ListBulkActions orders them
const ACTIONS = [
  action('edit', 'Edit'),
  action('delete', 'Delete'),
  action('assign', 'Assign To'),
  action('clear_assignment', 'Clear Assignment'),
  action('export', 'Export'),
  action('submit', 'Submit'),
  action('cancel', 'Cancel'),
  action('script', 'Send reminder'),
]

const labels = (group) => group.options.map((option) => option.label)

describe('bulk bar layout', () => {
  it('puts Edit, Assign To and Export in the bar and Delete apart', () => {
    const layout = layoutBulkActions(ACTIONS)
    expect(layout.buttons.map((b) => b.label)).toEqual([
      'Edit',
      'Assign To',
      'Export',
    ])
    expect(layout.buttons[0].icon).toBe('lucide-pencil')
    expect(layout.trash).toMatchObject({
      label: 'Delete',
      icon: 'lucide-trash-2',
    })
  })

  it('groups the rest in More, the list script last under its own label', () => {
    const { menu } = layoutBulkActions(ACTIONS)
    expect(menu.map(labels)).toEqual([
      ['Clear Assignment', 'Submit', 'Cancel'],
      ['Send reminder'],
    ])
    expect(menu[0].hideLabel).toBe(true)
    expect(menu[1].group).toBe('From the list script')
  })

  it('draws only what the permissions allow', () => {
    const layout = layoutBulkActions([action('export', 'Export')])
    expect(layout.buttons.map((b) => b.label)).toEqual(['Export'])
    expect(layout.menu).toEqual([])
    expect(layout.trash).toBeNull()
    expect(layoutBulkActions(undefined)).toEqual({
      buttons: [],
      menu: [],
      trash: null,
    })
  })

  it('lists every action but Delete in the bar order', () => {
    expect(
      getBulkOptions(layoutBulkActions(ACTIONS)).map((o) => o.label),
    ).toEqual([
      'Edit',
      'Assign To',
      'Export',
      'Clear Assignment',
      'Submit',
      'Cancel',
      'Send reminder',
    ])
  })
})

describe('row context menu', () => {
  const input = {
    rowOptions: [{ label: 'Open reference', onClick: noop }],
    bulk: layoutBulkActions(ACTIONS),
    open: noop,
    openInNewTab: noop,
    copyLink: noop,
  }

  it('acts on the row: open, row actions, bulk actions, Delete last in red', () => {
    const groups = getRowContextMenu(input)
    expect(groups.map(labels)).toEqual([
      ['Open', 'Open in new tab', 'Copy link'],
      ['Open reference'],
      [
        'Edit',
        'Assign To',
        'Export',
        'Clear Assignment',
        'Submit',
        'Cancel',
        'Send reminder',
      ],
      ['Delete'],
    ])
    expect(groups.at(-1).options[0].theme).toBe('red')
    expect(groups.every((group) => group.hideLabel)).toBe(true)
  })

  it('skips the row actions group when a script adds none', () => {
    const groups = getRowContextMenu({ ...input, rowOptions: [] })
    expect(groups).toHaveLength(3)
  })

  it('acts on a multi-selection under "N selected", without open or row actions', () => {
    const groups = getRowContextMenu({ ...input, selectionCount: 3 })
    expect(groups[0]).toMatchObject({ group: '3 selected', hideLabel: false })
    expect(groups.map(labels).flat()).not.toContain('Open')
    expect(groups.map(labels).flat()).not.toContain('Open reference')
    expect(labels(groups.at(-1))).toEqual(['Delete'])
  })

  it('falls back to the row menu when the selection has no actions', () => {
    const bulk = layoutBulkActions([])
    const groups = getRowContextMenu({ ...input, bulk, selectionCount: 3 })
    expect(labels(groups[0])).toEqual(['Open', 'Open in new tab', 'Copy link'])
  })

  it('acts on the selection only from a row inside one of several', () => {
    expect(isSelectionMenu('A', ['A', 'B'])).toBe(true)
    expect(isSelectionMenu('C', ['A', 'B'])).toBe(false)
    expect(isSelectionMenu('A', ['A'])).toBe(false)
  })
})

describe('browser context menu', () => {
  const noText = { toString: () => '', containsNode: () => false }

  beforeEach(() => {
    document.body.innerHTML = `
      <a data-slot="list-row"><span id="cell">Pump</span><input id="field" /></a>`
  })

  it('keeps the browser menu on Shift, in a field and on selected text', () => {
    const cell = document.getElementById('cell')
    const field = document.getElementById('field')
    expect(keepsBrowserMenu({ target: cell, shiftKey: true }, noText)).toBe(
      true,
    )
    expect(keepsBrowserMenu({ target: field }, noText)).toBe(true)
    const text = { toString: () => 'Pump', containsNode: () => true }
    expect(keepsBrowserMenu({ target: cell }, text)).toBe(true)
  })

  it('opens ours on a plain right-click on the row', () => {
    const cell = document.getElementById('cell')
    expect(keepsBrowserMenu({ target: cell }, noText)).toBe(false)
    const elsewhere = { toString: () => 'x', containsNode: () => false }
    expect(keepsBrowserMenu({ target: cell }, elsewhere)).toBe(false)
  })
})

describe('cell context menu', () => {
  const actions = {
    edit: noop,
    copy: noop,
    paste: noop,
    clear: noop,
    filter: noop,
  }
  const row = {
    rowOptions: [],
    bulk: layoutBulkActions(ACTIONS),
    open: noop,
    openInNewTab: noop,
    copyLink: noop,
  }
  const optionLabels = (options) => options.map((option) => option.label)

  it('offers Edit, Copy, Paste, Clear and Filter on an editable cell, with their keys', () => {
    const options = getCellOptions({
      ...actions,
      fieldLabel: 'Website',
      filterText: 'acme.com',
      isEditable: true,
    })
    expect(optionLabels(options)).toEqual([
      'Edit Website',
      'Copy',
      'Paste',
      'Clear',
      'Filter by “acme.com”',
    ])
    expect(options.map((option) => option.shortcut)).toEqual([
      'Enter',
      'Mod+C',
      'Mod+V',
      'Delete',
      undefined,
    ])
  })

  it('offers only Copy and Filter on a read-only cell', () => {
    const options = getCellOptions({
      ...actions,
      fieldLabel: 'Email',
      filterText: 'a@acme.com',
    })
    expect(optionLabels(options)).toEqual(['Copy', 'Filter by “a@acme.com”'])
  })

  it('hides Clear for a required field and Filter for an empty value', () => {
    const options = getCellOptions({
      ...actions,
      fieldLabel: 'Status',
      isEditable: true,
      isRequired: true,
    })
    expect(optionLabels(options)).toEqual(['Edit Status', 'Copy', 'Paste'])
  })

  it('shortens a long value in Filter by', () => {
    const [, filter] = getCellOptions({
      ...actions,
      fieldLabel: 'Notes',
      filterText: 'a very long value that goes on and on',
    })
    expect(filter.label).toBe('Filter by “a very long value that …”')
  })

  it('puts the cell group first, then the row menu', () => {
    const cellOptions = getCellOptions({ ...actions, fieldLabel: 'Website' })
    const groups = getRowContextMenu({ ...row, cellOptions })
    expect(groups.map(labels).slice(0, 2)).toEqual([
      ['Copy'],
      ['Open', 'Open in new tab', 'Copy link'],
    ])
  })

  it('sets or clears a column for a selection under "N selected"', () => {
    const cellOptions = getSelectionCellOptions({
      count: 3,
      fieldLabel: 'Industry',
      isEditable: true,
      setAll: noop,
      clearAll: noop,
    })
    const groups = getRowContextMenu({ ...row, cellOptions, selectionCount: 3 })
    expect(groups[0]).toMatchObject({ group: '3 selected', hideLabel: false })
    expect(labels(groups[0])).toEqual([
      'Set Industry for 3',
      'Clear Industry for 3',
    ])
    expect(labels(groups[1])).toContain('Edit')
  })

  it('offers no Clear for a required column and nothing for a read-only one', () => {
    const required = getSelectionCellOptions({
      count: 2,
      fieldLabel: 'Status',
      isEditable: true,
      isRequired: true,
    })
    expect(required.map((option) => option.label)).toEqual(['Set Status for 2'])
    expect(getSelectionCellOptions({ count: 2, fieldLabel: 'Email' })).toEqual(
      [],
    )
  })
})
