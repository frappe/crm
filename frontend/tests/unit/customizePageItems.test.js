import { describe, expect, it } from 'vitest'
import { LayoutList } from '@/components/GenericRecord/customize/layoutList'
import {
  getFieldCounts,
  getGripTooltip,
  getShownActions,
  getQuickActionItems,
  getSectionItems,
  getTabItems,
} from '@/components/GenericRecord/customize/pageItems'
import {
  getFootnote,
  getNotices,
} from '@/components/GenericRecord/customize/notices'

describe('getTabItems', () => {
  const tabs = [
    { value: 'activity', label: 'Activity' },
    { value: 'emails', label: 'Emails', isShown: false },
    { value: 'quotes', label: 'Quotes', isShown: false },
    { value: 'probe', label: 'Probe' },
    { value: 'comments', label: 'Comments', defaultHidden: true },
  ]

  it('says why a tab shows only sometimes', () => {
    const items = getTabItems(tabs, { builtinNames: ['activity', 'emails'] })
    expect(items.at(-1).defaultHidden).toBe(true)
    expect(items.map((item) => [item.name, item.isShown, item.reason])).toEqual(
      [
        ['activity', true, 'Not shown on this record'],
        ['emails', false, 'Shows when the record takes email'],
        ['quotes', false, 'Not shown on this record'],
        ['probe', true, 'Not shown on this record'],
        ['comments', true, 'Off by default on a desktop'],
      ],
    )
  })

  it('lets only a tab a script may name be hidden', () => {
    const items = getTabItems(tabs, {
      builtinNames: ['activity'],
      scriptNames: ['quotes'],
    })
    expect(
      items.filter((item) => item.canHide).map((item) => item.name),
    ).toEqual(['activity', 'quotes'])
  })
})

describe('getSectionItems', () => {
  it('says when SLA and Connections show, and which sections can start collapsed', () => {
    const items = getSectionItems(
      [
        { name: 'sla' },
        { name: 'details', label: 'Details', columns: [], opened: false },
        { name: 'contacts', label: 'Contacts', linkedList: {} },
        { name: 'connections', isShown: false },
      ],
      { noun: 'lead' },
    )
    expect(
      items.map((item) => [
        item.label,
        item.isShown,
        item.canCollapse,
        item.startsCollapsed,
      ]),
    ).toEqual([
      ['SLA', true, false, false],
      ['Details', true, true, true],
      ['Contacts', true, true, false],
      ['Connections', false, false, false],
    ])
    expect(items[0].reason).toBe('Shows when the lead has an SLA')
  })
})

describe('getQuickActionItems', () => {
  it('names an action as a script does and leaves out one no script can name', () => {
    const items = getQuickActionItems(
      [
        { key: 'call', label: 'Call', isShown: false },
        { key: 'comment', label: 'Comment', isShown: true },
        { key: 'copyLink', label: 'Copy link', isShown: true },
        { key: 'task', label: 'New task', isShown: true },
      ],
      {
        builtinNames: ['comment', 'copy_link'],
        getKey: (name) => (name === 'copy_link' ? 'copyLink' : name),
        scriptNames: ['call'],
      },
    )
    expect(items.map((item) => [item.name, item.key, item.isShown])).toEqual([
      ['call', 'call', false],
      ['comment', 'comment', true],
      ['copy_link', 'copyLink', true],
    ])
  })

  it('carries an action that is off by default, as Email', () => {
    const [email] = getQuickActionItems(
      [{ key: 'email', label: 'Email', isShown: false, defaultHidden: true }],
      { builtinNames: ['email'] },
    )
    expect(email).toMatchObject({ name: 'email', defaultHidden: true })
  })
})

describe('getGripTooltip', () => {
  it('says the grip drags, unless a script sets the order', () => {
    expect(getGripTooltip({ isOrderCode: false })).toBe(
      'Drag to move, click for options',
    )
    expect(getGripTooltip({ isOrderCode: true })).toBe('Click for options')
  })
})

describe('getNotices', () => {
  const plain = { isOrderCode: false, isItemsCode: false }
  const state = (changes = {}) => ({
    script: { name: 'Lead script' },
    problems: [],
    isCode: false,
    hasOldScript: false,
    tabs: plain,
    panelSections: plain,
    quickActions: plain,
    ...changes,
  })

  it('says nothing when nothing is in the way', () => {
    expect(getNotices(state(), 'Lead')).toEqual([])
  })

  it('lists each problem by line when Save was refused', () => {
    const notices = getNotices(
      state({
        problems: [{ line: 4, message: 'Bad key' }, { message: 'Oops' }],
      }),
      'Lead',
    )
    expect(notices[0].theme).toBe('red')
    expect(notices[0].lines).toEqual(['Line 4: Bad key', 'Oops'])
    expect(notices[0].action.label).toBe('Open script')
  })

  it('names the list whose order the script works out in code', () => {
    const notices = getNotices(
      state({ tabs: { isOrderCode: true, isItemsCode: false } }),
      'Lead',
    )
    expect(notices.map((notice) => notice.title)).toEqual([
      'Tab order is set in the page script. You can still hide and add tabs.',
    ])
    expect(notices[0].action.label).toBe('Open script')
  })

  it('says only that the script is code when it is not a plain object', () => {
    const notices = getNotices(
      state({ isCode: true, tabs: { isOrderCode: true } }),
      'Lead',
    )
    expect(notices).toHaveLength(1)
    expect(notices[0].theme).toBe('amber')
  })

  it('has no Open script button without a site script', () => {
    const notices = getNotices(state({ script: null, isCode: true }), 'Lead')
    expect(notices[0].action).toBeFalsy()
  })

  it('notes an older script only when one is enabled', () => {
    expect(getFootnote(state())).toBe('')
    expect(getFootnote(state({ hasOldScript: true }))).toMatch(/older script/)
  })
})

describe('getShownActions', () => {
  const actions = [
    { key: 'call', label: 'Call', isShown: true },
    { key: 'email', label: 'Email', isShown: false },
    { key: 'copyLink', label: 'Copy link', isShown: true },
    { key: 'newTask', label: 'New task', isShown: true, menuOnly: true },
    { key: 'print', label: 'Print', isShown: true },
  ]
  const getList = () =>
    new LayoutList(
      getQuickActionItems(actions, {
        builtinNames: ['call', 'email', 'copy_link', 'print'],
        getKey: (name) => (name === 'copy_link' ? 'copyLink' : name),
      }),
      { items: {}, codeItems: [] },
    )
  const keys = (list) => getShownActions(actions, list).map((a) => a.key)

  it('draws the row the page shows: none this record leaves out', () => {
    expect(keys(getList())).toEqual(['call', 'copyLink', 'newTask', 'print'])
  })

  it('follows the order and hiding as they change, one it does not hold keeps its place', () => {
    const list = getList()
    list.move(['print', 'email', 'copy_link', 'call'])
    list.hide('copy_link')
    expect(keys(list)).toEqual(['print', 'newTask', 'call'])
  })
})

describe('getFieldCounts', () => {
  it('counts the fields of field sections only', () => {
    const sections = [
      { name: 'sla' },
      {
        name: 'details',
        columns: [{ fields: ['a', 'b'] }, { fields: ['c'] }],
      },
      { name: 'empty', columns: [{}] },
    ]
    expect(getFieldCounts(sections)).toEqual({ details: 3, empty: 0 })
  })
})
