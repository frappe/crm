import { describe, expect, it } from 'vitest'
import {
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
  ]

  it('says why a tab shows only sometimes', () => {
    const items = getTabItems(tabs, { builtinNames: ['activity', 'emails'] })
    expect(items.map((item) => [item.name, item.isShown, item.reason])).toEqual(
      [
        ['activity', true, ''],
        ['emails', false, 'When the record takes email'],
        ['quotes', false, 'Not shown on this record'],
        ['probe', true, ''],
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
  it('counts a field section and says when SLA and Connections show', () => {
    const field = (name) => ({ name })
    const items = getSectionItems(
      [
        { name: 'sla' },
        {
          name: 'details',
          label: 'Details',
          columns: [{ fields: [field('a'), field('b')] }],
        },
        {
          name: 'person',
          label: 'Person',
          columns: [{ fields: [field('c')] }],
        },
        { name: 'connections', isShown: false },
      ],
      { noun: 'lead' },
    )
    expect(
      items.map((item) => [item.label, item.reason, item.isShown]),
    ).toEqual([
      ['SLA', 'When the lead has one', true],
      ['Details', '2 fields', true],
      ['Person', '1 field', true],
      ['Connections', 'When it has any', false],
    ])
  })
})

describe('getNotices', () => {
  const plain = { isOrderCode: false, isHiddenCode: false }
  const state = (changes = {}) => ({
    script: { name: 'Lead script' },
    problems: [],
    isCode: false,
    hasOldScript: false,
    tabs: plain,
    panelSections: plain,
    ...changes,
  })

  it('shows how to use the page when nothing is in the way', () => {
    const notices = getNotices(state(), 'Lead')
    expect(notices.map((notice) => notice.theme)).toEqual(['gray'])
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
      state({ tabs: { isOrderCode: true, isHiddenCode: false } }),
      'Lead',
    )
    expect(notices.map((notice) => notice.title)).toEqual([
      "Tabs can't be dragged here",
    ])
  })

  it('says only that the script is code when it is not a plain object', () => {
    const notices = getNotices(
      state({ isCode: true, tabs: { isOrderCode: true } }),
      'Lead',
    )
    expect(notices).toHaveLength(1)
    expect(notices[0].title).toBe("This page can't change the site's script")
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
