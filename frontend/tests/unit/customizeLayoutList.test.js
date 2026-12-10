import { describe, expect, it } from 'vitest'
import {
  LayoutList,
  reorderSubset,
} from '@/components/GenericRecord/customize/layoutList'

const READ = {
  order: null,
  isOrderCode: false,
  hidden: ['emails'],
  isHiddenCode: false,
  codeHidden: [],
}

function getList(read = READ) {
  const names = ['activity', 'emails', 'details', 'notes', 'attachments']
  return new LayoutList(
    names.map((name) => ({ name, label: name, isShown: name !== 'emails' })),
    read,
  )
}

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
    expect(list.order).toEqual([
      'details',
      'emails',
      'activity',
      'notes',
      'attachments',
    ])
    list.show('emails')
    expect(list.placed.map((item) => item.name)).toEqual(list.order)
  })

  it('gives the full order only once it changed, and the names to hide and show', () => {
    const list = getList()
    expect(list.isDirty).toBe(false)
    list.hide('notes')
    list.show('emails')
    expect(list.changes).toEqual({
      order: null,
      hide: ['notes'],
      show: ['emails'],
    })
    list.move(['notes', 'activity'])
    expect(list.changes.order).toEqual([
      'notes',
      'emails',
      'details',
      'activity',
      'attachments',
    ])
  })

  it('is clean again when an item is hidden and shown back', () => {
    const list = getList()
    list.hide('notes')
    list.show('notes')
    expect(list.isDirty).toBe(false)
  })

  it('cannot move an order the script works out in code', () => {
    const list = getList({ ...READ, isOrderCode: true })
    list.move(['notes', 'activity'])
    expect(list.isDirty).toBe(false)
  })

  it('cannot hide or show an item whose hidden is code', () => {
    const list = getList({ ...READ, codeHidden: ['notes'] })
    list.hide('notes')
    expect(list.hidden).toEqual(['emails'])
    expect(getList({ ...READ, isHiddenCode: true }).canHide('details')).toBe(
      false,
    )
  })

  it('leaves out a hidden name the page does not have', () => {
    const list = getList({ ...READ, hidden: ['emails', 'gone'] })
    expect(list.hiddenItems.map((item) => item.name)).toEqual(['emails'])
    expect(list.changes.show).toEqual([])
  })
})
