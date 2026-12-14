// The phone list's Select mode rules: a long-press picks, a long-press while
// selecting toggles, unpicking the last row ends it, and one picked record's sheet.
import {
  endsSelect,
  getOneRecordSheet,
  pickGroup,
  pickOnLongPress,
} from '@/utils/phoneSelection'

const labels = (groups) =>
  groups.map((group) => group.options.map((option) => option.label))

describe('phone Select mode', () => {
  test('a long-press turns Select on with that row picked', () => {
    expect(pickOnLongPress({ selecting: false, selection: [] }, 'L-1')).toEqual(
      { selecting: true, selection: ['L-1'] },
    )
  })

  test('a long-press while selecting toggles, as a tap does', () => {
    const state = { selecting: true, selection: ['L-1'] }
    expect(pickOnLongPress(state, 'L-2').selection).toEqual(['L-1', 'L-2'])
    expect(pickOnLongPress(state, 'L-1')).toEqual({
      selecting: true,
      selection: [],
    })
  })

  test('unpicking the last row ends Select; starting at none does not', () => {
    expect(endsSelect(['L-1'], [])).toBe(true)
    expect(endsSelect(['L-1', 'L-2'], ['L-2'])).toBe(false)
    expect(endsSelect([], [])).toBe(false)
    expect(endsSelect([], ['L-1'])).toBe(false)
  })

  test("a group's Select N turns Select on with its rows; Deselect N drops them", () => {
    const on = pickGroup({ selecting: false, selection: ['X'] }, ['A', 'B'])
    expect(on).toEqual({ selecting: true, selection: ['X', 'A', 'B'] })
    expect(pickGroup(on, ['A', 'B'])).toEqual({
      selecting: true,
      selection: ['X'],
    })
  })
})

describe('one picked record sheet', () => {
  const bulkOptions = [
    { label: 'Edit', theme: 'gray' },
    { label: 'Export', theme: 'gray' },
    { label: 'Delete', theme: 'red' },
  ]

  test('Copy link and the row actions, then bulk, then Delete', () => {
    const sheet = getOneRecordSheet({
      copyLink: () => {},
      rowOptions: [{ label: 'Call back' }, { label: 'Add Note' }],
      bulkOptions,
    })
    expect(labels(sheet)).toEqual([
      ['Copy link', 'Call back', 'Add Note'],
      ['Edit', 'Export'],
      ['Delete'],
    ])
    expect(sheet.every((group) => group.hideLabel)).toBe(true)
  })

  test('no row actions and no Delete leave those groups out', () => {
    const sheet = getOneRecordSheet({
      copyLink: () => {},
      bulkOptions: bulkOptions.slice(0, 1),
    })
    expect(labels(sheet)).toEqual([['Copy link'], ['Edit']])
  })

  test('Copy link calls back', () => {
    const copyLink = vi.fn()
    getOneRecordSheet({ copyLink, bulkOptions })[0].options[0].onClick()
    expect(copyLink).toHaveBeenCalled()
  })
})
