import {
  createRowCursor,
  extendSelection,
  getNextAnchor,
  rowNameAt,
  toggleName,
} from '@/utils/genericListKeys'

describe('generic list keys', () => {
  it('reads the row name its first cell marks', () => {
    document.body.innerHTML = `
      <a data-slot="list-row">
        <div data-slot="list-cell"><div data-row-name="TODO-1">x</div></div>
        <div data-slot="list-cell"><span id="inner">y</span></div>
      </a>
      <span id="outside"></span>`
    expect(rowNameAt(document.getElementById('inner'))).toBe('TODO-1')
    expect(rowNameAt(document.getElementById('outside'))).toBeNull()
    expect(rowNameAt(null)).toBeNull()
  })
})

describe('generic list row cursor', () => {
  it('follows the later of the pointer and the focus', () => {
    const cursor = createRowCursor()
    cursor.focus('A')
    expect(cursor.current).toBe('A')
    cursor.hover('B')
    expect(cursor.current).toBe('B')
    cursor.hover(null)
    expect(cursor.current).toBe('A')
    cursor.focus(null)
    expect(cursor.current).toBeNull()
  })

  it('keeps the hovered row when focus leaves another', () => {
    const cursor = createRowCursor()
    cursor.hover('B')
    cursor.focus('A')
    cursor.focus(null)
    expect(cursor.current).toBe('B')
  })
})

describe('generic list selection', () => {
  const names = ['A', 'B', 'C', 'D', 'E']

  it('toggles one name', () => {
    expect(toggleName(['A'], 'B')).toEqual(['A', 'B'])
    expect(toggleName(['A', 'B'], 'A')).toEqual(['B'])
  })

  it('extends from the anchor to the row, either way', () => {
    expect(extendSelection(['B'], names, 'B', 'D')).toEqual(['B', 'C', 'D'])
    expect(extendSelection(['D'], names, 'D', 'B')).toEqual(['D', 'B', 'C'])
  })

  it('selects the row alone with no anchor or one not shown', () => {
    expect(extendSelection([], names, null, 'C')).toEqual(['C'])
    expect(extendSelection(['Z'], names, 'Z', 'C')).toEqual(['Z', 'C'])
  })

  it('anchors on the one row toggled and forgets on an empty selection', () => {
    expect(getNextAnchor([], ['B'], null)).toBe('B')
    expect(getNextAnchor(['B'], ['B', 'D'], 'B')).toBe('D')
    expect(getNextAnchor(['B', 'D'], ['B'], 'D')).toBe('D')
    expect(getNextAnchor(['B'], ['A', 'B', 'C'], 'B')).toBe('B')
    expect(getNextAnchor(['B'], [], 'B')).toBeNull()
  })
})
