import { describe, expect, it } from 'vitest'
import {
  LayoutList,
  reorderSubset,
} from '@/components/GenericRecord/customize/layoutList'

const READ = {
  order: null,
  isOrderCode: false,
  items: { emails: { hidden: true } },
  isItemsCode: false,
  codeItems: [],
}

function getList(read = READ) {
  const names = ['activity', 'emails', 'details', 'notes', 'attachments']
  return new LayoutList(
    [
      ...names.map((name) => ({
        name,
        label: name,
        isShown: !['emails', 'attachments'].includes(name),
      })),
      { name: 'comments', label: 'Comments', defaultHidden: true },
    ],
    read,
  )
}

const names = (items) => items.map((item) => item.name)

describe('reorderSubset', () => {
  it('moves the named items among their own slots only', () => {
    expect(reorderSubset(['a', 'x', 'b', 'c'], ['c', 'a', 'b'])).toEqual([
      'c',
      'x',
      'a',
      'b',
    ])
  })
})

describe('LayoutList', () => {
  it('keeps a hidden item in its place, so it comes back there', () => {
    const list = getList()
    list.move(['details', 'activity', 'notes', 'attachments'])
    expect(list.order.slice(0, 5)).toEqual([
      'details',
      'emails',
      'activity',
      'notes',
      'attachments',
    ])
    list.show('emails')
    expect(names(list.placed)).toEqual(list.order.slice(0, 5))
  })

  it('gives the full order only once it changed, and the hidden to set', () => {
    const list = getList()
    expect(list.isDirty).toBe(false)
    list.hide('notes')
    list.show('emails')
    expect(list.changes).toEqual({
      order: null,
      set: [
        { name: 'emails', key: 'hidden', value: null },
        { name: 'notes', key: 'hidden', value: true },
      ],
    })
    list.move(['notes', 'activity'])
    expect(list.changes.order.slice(0, 5)).toEqual([
      'notes',
      'emails',
      'details',
      'activity',
      'attachments',
    ])
    expect(list.changeCount).toBe(3)
  })

  it('shows an item that is off by default with hidden: false', () => {
    const list = getList()
    expect(names(list.hiddenItems)).toEqual(['emails', 'comments'])
    list.show('comments')
    expect(list.changes.set).toEqual([
      { name: 'comments', key: 'hidden', value: false },
    ])
    const shown = getList({ ...READ, items: { comments: { hidden: false } } })
    expect(names(shown.hiddenItems)).toEqual([])
    shown.hide('comments')
    expect(shown.changes.set).toEqual([
      { name: 'comments', key: 'hidden', value: null },
    ])
  })

  it('is clean again when an item is hidden and shown back', () => {
    const list = getList()
    list.hide('notes')
    list.show('notes')
    expect(list.isDirty).toBe(false)
  })

  it('moves an item past the shown item next to it', () => {
    const list = getList()
    list.moveBy('details', -1)
    expect(names(list.placed).slice(0, 3)).toEqual([
      'details',
      'activity',
      'notes',
    ])
    expect(list.canMove('details', -1)).toBe(false)
    expect(list.canMove('attachments', 1)).toBe(false)
  })

  it('marks an item that shows only sometimes, not one the site hid', () => {
    const list = getList()
    expect(list.isConditional('attachments')).toBe(true)
    expect(list.isConditional('emails')).toBe(false)
    expect(list.isConditional('notes')).toBe(false)
  })

  it('sets whether a section starts collapsed, over its default', () => {
    const list = new LayoutList(
      [
        { name: 'sla', canCollapse: false },
        { name: 'Deal Details', canCollapse: true, startsCollapsed: false },
        { name: 'contacts', canCollapse: true, startsCollapsed: true },
      ],
      { ...READ, items: { contacts: { collapsed: false } } },
    )
    expect(list.collapsed).toEqual({ 'Deal Details': false, contacts: false })
    list.setCollapsed('Deal Details', true)
    list.setCollapsed('sla', true)
    expect(list.changes.set).toEqual([
      { name: 'Deal Details', key: 'collapsed', value: true },
    ])
    list.setCollapsed('Deal Details', false)
    expect(list.isDirty).toBe(false)
  })

  it('cannot move an order the script works out in code', () => {
    const list = getList({ ...READ, isOrderCode: true })
    list.move(['notes', 'activity'])
    list.moveBy('notes', -1)
    expect(list.isDirty).toBe(false)
  })

  it('cannot change an item whose hidden or collapsed is code', () => {
    const list = getList({ ...READ, codeItems: ['notes'] })
    list.hide('notes')
    expect(list.hidden).toEqual(['emails', 'comments'])
    expect(getList({ ...READ, isItemsCode: true }).canChange('details')).toBe(
      false,
    )
  })

  it('leaves out a hidden name the page does not have', () => {
    const list = getList({ ...READ, items: { gone: { hidden: true } } })
    expect(names(list.hiddenItems)).toEqual(['comments'])
    expect(list.changes.set).toEqual([])
  })
})

function getSections(read = { ...READ, items: {} }, beneath = null) {
  return new LayoutList(
    [
      { name: 'people', label: 'People', isShown: true, isSticky: true },
      { name: 'sla', label: 'SLA', isShown: true, isSticky: true },
      { name: 'next_step', label: 'Next step', isShown: true, isSticky: false },
      { name: 'contacts', label: 'Contacts', isShown: true, isSticky: false },
    ],
    read,
    beneath,
  )
}

describe('LayoutList: kept at the top', () => {
  it('splits the shown sections by sticky, each in order', () => {
    const list = getSections()
    expect(names(list.getPlacedBySticky(true))).toEqual(['people', 'sla'])
    expect(names(list.getPlacedBySticky(false))).toEqual([
      'next_step',
      'contacts',
    ])
  })

  it('keeps a section dragged across the line at the top, or no longer', () => {
    const list = getSections()
    list.arrange(['people', 'contacts', 'sla'], ['next_step'])
    expect(list.sticky.contacts).toBe(true)
    expect(list.order).toEqual(['people', 'contacts', 'sla', 'next_step'])
    list.arrange(['contacts', 'sla'], ['people', 'next_step'])
    expect(list.changes).toEqual({
      order: ['contacts', 'sla', 'people', 'next_step'],
      set: [
        { name: 'people', key: 'sticky', value: false },
        { name: 'contacts', key: 'sticky', value: true },
      ],
    })
  })

  it('moves a section up or down within its own group', () => {
    const list = getSections()
    expect(list.canMove('next_step', -1)).toBe(false)
    expect(list.canMove('sla', 1)).toBe(false)
    list.moveBy('sla', -1)
    expect(list.order.slice(0, 2)).toEqual(['sla', 'people'])
  })

  it('reads sticky from the layer, then its default', () => {
    const list = getSections({
      ...READ,
      items: { people: { sticky: false }, contacts: { sticky: true } },
    })
    expect(list.sticky).toEqual({
      people: false,
      sla: true,
      next_step: false,
      contacts: true,
    })
  })
})

describe('LayoutList: a layer over the team layout', () => {
  const team = { ...READ, items: { notes: { hidden: true } } }

  it('starts from the team layout under the user’s own', () => {
    const own = { ...READ, items: { activity: { hidden: true } } }
    const layered = new LayoutList(Object.values(getList().items), own, team)
    expect(layered.hidden).toEqual(['activity', 'notes', 'comments'])
    expect(layered.getHiddenBy('activity')).toBe('you')
    expect(layered.getHiddenBy('notes')).toBe('team')
    expect(layered.getHiddenBy('comments')).toBe('default')
    expect(layered.getHiddenBy('details')).toBe(null)
  })

  it('writes hidden: false to show what the team hid, and drops a key back to the team', () => {
    const own = { ...READ, items: {} }
    const items = Object.values(getList().items)
    const list = new LayoutList(items, own, team)
    list.show('notes')
    list.show('comments')
    list.hide('details')
    expect(list.getHiddenBy('details')).toBe('you')
    expect(list.changes.set).toEqual([
      { name: 'details', key: 'hidden', value: true },
      { name: 'notes', key: 'hidden', value: false },
      { name: 'comments', key: 'hidden', value: false },
    ])
  })

  it('says the team hid an item when the team layout is the one edited', () => {
    const list = new LayoutList(Object.values(getList().items), team)
    expect(list.getHiddenBy('notes')).toBe('team')
    list.hide('details')
    expect(list.getHiddenBy('details')).toBe('team')
  })
})

describe('LayoutList.refreshItems', () => {
  it('takes the new details of listed items and keeps what was arranged', () => {
    const fields = (count) => ({
      name: 'fields',
      label: 'Fields',
      lines: [{ name: 'org', label: 'Organization', count }],
    })
    const list = new LayoutList(
      [{ name: 'people', label: 'People' }, fields(15)],
      { ...READ, items: {} },
    )
    list.moveBy('fields', -1)
    list.refreshItems([
      { name: 'people', label: 'People' },
      fields(16),
      { name: 'unknown', label: 'Unknown' },
    ])
    expect(list.items.fields.lines[0].count).toBe(16)
    expect(list.order).toEqual(['fields', 'people'])
    expect(list.items.unknown).toBeUndefined()
  })
})
