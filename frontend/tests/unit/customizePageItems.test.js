import { describe, expect, it } from 'vitest'
import { LayoutList } from '@/components/GenericRecord/customize/layoutList'
import {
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
    const items = getSectionItems([
      { name: 'sla' },
      { name: 'contacts', label: 'Contacts', linkedList: {}, opened: false },
      { name: 'connections', isShown: false },
    ])
    expect(
      items.map((item) => [
        item.label,
        item.isShown,
        item.canCollapse,
        item.startsCollapsed,
      ]),
    ).toEqual([
      ['SLA', true, false, false],
      ['Contacts', true, true, true],
      ['Connections', false, false, false],
    ])
    expect(items[0].reason).toBe('Shows when this record has an SLA')
  })

  it('makes the field sections one Fields card in the place of the first', () => {
    const items = getSectionItems([
      { name: 'people', sticky: true },
      {
        name: 'details',
        label: 'Details',
        columns: [{ fields: ['a', 'b'] }, { fields: ['c'] }],
        sticky: true,
      },
      { name: 'sla' },
      { name: 'org', label: 'Organization', columns: [{}], isShown: false },
    ])
    expect(items.map((item) => item.name)).toEqual(['people', 'fields', 'sla'])
    expect(items[1]).toMatchObject({
      label: 'Fields',
      isShown: true,
      isSticky: true,
      canCollapse: false,
      lines: [
        { name: 'details', label: 'Details', count: 3 },
        { name: 'org', label: 'Organization', count: 0 },
      ],
    })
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
    expect(getNotices(state())).toEqual([])
  })

  it('lists each problem by line when Save was refused', () => {
    const opened = []
    const notices = getNotices(
      state({
        problems: [{ line: 4, message: 'Bad key' }, { message: 'Oops' }],
      }),
      (name) => opened.push(name),
    )
    expect(notices[0].theme).toBe('red')
    expect(notices[0].lines).toEqual(['Line 4: Bad key', 'Oops'])
    expect(notices[0].action.label).toBe('Open script')
    notices[0].action.onClick()
    expect(opened).toEqual(['Lead script'])
  })

  it('has no Open script button for one who cannot open Page scripts', () => {
    const notices = getNotices(state({ isCode: true }))
    expect(notices[0].action).toBeFalsy()
  })

  it('says nothing of what the script sets in code: the items say it', () => {
    const notices = getNotices(
      state({ tabs: { isOrderCode: true, isItemsCode: true } }),
    )
    expect(notices).toEqual([])
  })

  it('says only that the script is code when it is not a plain object', () => {
    const notices = getNotices(
      state({ isCode: true, tabs: { isOrderCode: true } }),
    )
    expect(notices).toHaveLength(1)
    expect(notices[0].theme).toBe('amber')
  })

  it('has no Open script button without a site script', () => {
    const notices = getNotices(state({ script: null, isCode: true }))
    expect(notices[0].action).toBeFalsy()
  })

  it('notes other page settings only when an old script is enabled', () => {
    expect(getFootnote(state())).toBe('')
    expect(getFootnote(state({ hasOldScript: true }))).toBe(
      'Other page settings can also move or hide items here.',
    )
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
