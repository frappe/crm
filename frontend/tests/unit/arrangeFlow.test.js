import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import {
  applyChanges,
  getArrangeMessage,
  getChangeLines,
  getIdeas,
  readDraft,
} from '@/components/GenericRecord/customize/arrangeFlow'
import { LayoutList } from '@/components/GenericRecord/customize/layoutList'
import { readLayout } from '@/pageScripts/layoutSource'

const TABS = ['activity', 'emails', 'details', 'calls', 'notes']
const SECTIONS = ['sla', 'organization_section']
const ACTIONS = ['call', 'print']
const LABELS = { organization_section: 'Organization Details', sla: 'SLA' }

const SENT = `export default {
  header: {
    archive: { label: 'Archive', run: (page) => page.toast.info('Archived') },
  },
}
`

function getLists(source = SENT) {
  const read = readLayout(source)
  const items = (names, extra = {}) =>
    names.map((name) => ({
      name,
      label: LABELS[name] || name[0].toUpperCase() + name.slice(1),
      isShown: true,
      canHide: true,
      ...extra,
    }))
  return reactive({
    tabs: new LayoutList(items(TABS), read.tabs),
    panelSections: new LayoutList(
      items(SECTIONS, { canCollapse: true }),
      read.panelSections,
    ),
    quickActions: new LayoutList(items(ACTIONS), read.quickActions),
  })
}

const withLayout = (layout) =>
  SENT.replace('export default {\n', `export default {\n${layout}\n`)

const text = (line) => line.parts.map((part) => part.text).join('')

describe('getArrangeMessage', () => {
  it('names the page, the skill part and the script as Save would write it', () => {
    const message = getArrangeMessage({
      doctype: 'CRM Deal',
      scriptName: 'Deal page script',
      script: SENT,
      request: ' Hide Calls ',
    })
    expect(message).toContain("CRM's Arrange page")
    expect(message).toContain('"From Arrange page" part')
    expect(message).toContain('row name "Deal page script"')
    expect(message).toContain("archive: { label: 'Archive'")
    expect(message.endsWith('Hide Calls')).toBe(true)
  })

  it('says when the page has no site script yet', () => {
    const message = getArrangeMessage({
      doctype: 'CRM Deal',
      scriptName: '',
      script: '',
      request: 'Hide Calls',
    })
    expect(message).toContain('no site script yet')
    expect(message).toContain('export default {}')
  })
})

describe('readDraft', () => {
  it('turns a draft into unsaved changes: order, hidden and collapsed', () => {
    const lists = getLists()
    const draft = withLayout(`  order: { tabs: ['activity', 'notes'] },
  tabs: { calls: { hidden: true } },
  panelSections: { organization_section: { collapsed: true } },`)
    const read = readDraft(lists, SENT, draft)
    expect(read.status).toBe('changed')
    applyChanges(lists, read.changes)
    expect(lists.tabs.order).toEqual([
      'activity',
      'notes',
      'emails',
      'details',
      'calls',
    ])
    expect(lists.tabs.hidden).toEqual(['calls'])
    expect(lists.panelSections.collapsed.organization_section).toBe(true)
    // the header counts them as a hand change would
    expect(lists.tabs.changeCount + lists.panelSections.changeCount).toBe(3)
  })

  it('writes one line per change from the keys, the moved item by its label', () => {
    const lists = getLists()
    const draft = withLayout(`  order: { tabs: ['activity', 'notes'] },
  tabs: { calls: { hidden: true } },
  panelSections: { organization_section: { collapsed: true } },`)
    const read = readDraft(lists, SENT, draft)
    applyChanges(lists, read.changes)
    const lines = getChangeLines(lists, read.changes)
    expect(lines.map(text)).toEqual([
      'Moved Notes after Activity',
      'Hid the Calls tab',
      'Organization Details starts collapsed',
    ])
    expect(lines[0]).toMatchObject({ list: 'tabs', name: 'notes' })
    expect(lines[0].parts[1]).toEqual({ text: 'Notes', isName: true })
  })

  it('ignores formatting: a draft that only reformats the script changes nothing', () => {
    const draft = SENT.replaceAll("'", '"').replace('  header', '\n  header')
    expect(readDraft(getLists(), SENT, draft).status).toBe('same')
  })

  it('refuses a draft that changes a key other than the layout', () => {
    const lists = getLists()
    const draft = withLayout(
      `  tabs: { calls: { hidden: true, label: 'Phone' } },`,
    )
    expect(readDraft(lists, SENT, draft)).toEqual({
      status: 'not_layout',
      changes: [],
    })
    const button = SENT.replace("'Archive'", "'Archive deal'")
    expect(readDraft(lists, SENT, button).status).toBe('not_layout')
    expect(readDraft(lists, SENT, 'export default {').status).toBe('not_layout')
    expect(lists.tabs.isDirty).toBe(false)
  })

  it('refuses a draft that names an item the page does not have', () => {
    const lists = getLists()
    const draft = withLayout(`  tabs: { budget: { hidden: true } },`)
    expect(readDraft(lists, SENT, draft).status).toBe('unknown')
    const order = withLayout(`  order: { tabs: ['budget', 'activity'] },`)
    expect(readDraft(lists, SENT, order).status).toBe('unknown')
  })

  it('reads against the script it sent: keys already there are not changes', () => {
    const sent = withLayout(`  tabs: { emails: { hidden: true } },`)
    const lists = getLists(sent)
    const draft = withLayout(
      `  tabs: { emails: { hidden: true }, calls: { hidden: true } },`,
    )
    const read = readDraft(lists, sent, draft)
    expect(read.changes).toEqual([
      {
        list: 'tabs',
        name: 'calls',
        key: 'hidden',
        before: false,
        after: true,
      },
    ])
  })

  it('takes a dropped key back to the item default', () => {
    const sent = withLayout(`  tabs: { calls: { hidden: true } },`)
    const lists = getLists(sent)
    const read = readDraft(lists, sent, SENT)
    applyChanges(lists, read.changes)
    expect(lists.tabs.hidden).toEqual([])
    expect(getChangeLines(lists, read.changes).map(text)).toEqual([
      'Showed the Calls tab',
    ])
  })
})

describe('one ask is one undo step', () => {
  it('puts every change of the ask back, and on again for redo', () => {
    const lists = getLists()
    const draft =
      withLayout(`  order: { tabs: ['activity', 'notes'], quickActions: ['print'] },
  tabs: { calls: { hidden: true } },`)
    const { changes } = readDraft(lists, SENT, draft)
    applyChanges(lists, changes)
    applyChanges(lists, changes, 'before')
    expect(lists.tabs.order).toEqual(TABS)
    expect(lists.tabs.hidden).toEqual([])
    expect(lists.quickActions.order).toEqual(ACTIONS)
    expect(lists.tabs.isDirty || lists.quickActions.isDirty).toBe(false)
    applyChanges(lists, changes)
    expect(lists.quickActions.order).toEqual(['print', 'call'])
    expect(lists.tabs.hidden).toEqual(['calls'])
  })

  it('keeps a hand change on another item when the ask is undone', () => {
    const lists = getLists()
    const { changes } = readDraft(
      lists,
      SENT,
      withLayout(`  tabs: { calls: { hidden: true } },`),
    )
    applyChanges(lists, changes)
    lists.tabs.hide('details')
    applyChanges(lists, changes, 'before')
    expect(lists.tabs.hidden).toEqual(['details'])
  })
})

describe('the lock while Flow works', () => {
  it('stops hand changes, not Flow’s', () => {
    const lists = getLists()
    lists.tabs.isLocked = true
    lists.tabs.hide('calls')
    lists.tabs.move(['notes', 'activity'])
    expect(lists.tabs.isDirty).toBe(false)
    applyChanges(lists, [
      {
        list: 'tabs',
        name: 'calls',
        key: 'hidden',
        before: false,
        after: true,
      },
    ])
    expect(lists.tabs.hidden).toEqual(['calls'])
  })
})

describe('getIdeas', () => {
  it('offers asks made of the page’s own items', () => {
    expect(getIdeas(getLists())).toEqual([
      'Put Notes after Activity',
      'Hide Calls',
      'Collapse SLA',
    ])
  })
})
