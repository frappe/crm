import { describe, expect, it, vi } from 'vitest'
import {
  getCardMenu,
  getTabMenu,
} from '@/components/GenericRecord/customize/itemMenus'
import { LayoutList } from '@/components/GenericRecord/customize/layoutList'
import { FIELDS_BLOCK } from '@/utils/fieldsBlock'

const READ = {
  order: null,
  isOrderCode: false,
  items: {},
  isItemsCode: false,
  codeItems: [],
}

function getList(names) {
  return new LayoutList(
    names.map((name) => ({ name, label: name, isShown: true })),
    READ,
  )
}

const labels = (groups) =>
  groups.map((group) => group.options.map((option) => option.label))

describe('getTabMenu', () => {
  const tabs = getList(['activity', 'details', 'notes'])

  it('gives the Details tab Edit fields… before Hide', () => {
    const onEditFields = vi.fn()
    const groups = getTabMenu(tabs, 'details', { scope: 'me', onEditFields })
    expect(labels(groups).at(-1)).toEqual(['Edit fields…', 'Hide'])
    const option = groups.at(-1).options[0]
    expect(option.icon).toBe('lucide-list')
    option.onClick()
    expect(onEditFields).toHaveBeenCalledOnce()
  })

  it('gives another tab no Edit fields…', () => {
    const groups = getTabMenu(tabs, 'notes', {
      scope: 'me',
      onEditFields: vi.fn(),
    })
    expect(labels(groups).flat()).not.toContain('Edit fields…')
  })

  it('gives the Details tab no Edit fields… without onEditFields', () => {
    const groups = getTabMenu(tabs, 'details', { scope: 'me' })
    expect(labels(groups).flat()).not.toContain('Edit fields…')
    expect(labels(groups).at(-1)).toEqual(['Hide'])
  })
})

describe('getCardMenu', () => {
  it('keeps Edit fields… on the Fields card', () => {
    const cards = getList([FIELDS_BLOCK, 'contacts'])
    const groups = getCardMenu(cards, FIELDS_BLOCK, {
      scope: 'me',
      onEditFields: vi.fn(),
    })
    expect(labels(groups).at(-1)).toEqual(['Edit fields…', 'Hide'])
  })
})
