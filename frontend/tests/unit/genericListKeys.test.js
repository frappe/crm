import {
  createRowCursor,
  extendSelection,
  getListKeyAction,
  getNextAnchor,
  isOverlayOpen,
  rowNameAt,
  toggleName,
} from '@/utils/genericListKeys'

const ready = { hasCursor: true, hasSelection: true, overlayOpen: false }

function keydown(key, init = {}, target = document.body) {
  return { key, target, ...init }
}

describe('generic list keys', () => {
  it('maps x, Shift+X, . and Esc to their actions', () => {
    expect(getListKeyAction(keydown('x'), ready)).toBe('toggle')
    expect(getListKeyAction(keydown('X', { shiftKey: true }), ready)).toBe(
      'extend',
    )
    expect(getListKeyAction(keydown('.'), ready)).toBe('menu')
    expect(getListKeyAction(keydown('Escape'), ready)).toBe('clear')
    expect(getListKeyAction(keydown('y'), ready)).toBeNull()
  })

  it('does nothing with Ctrl, Alt or Meta held', () => {
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
      expect(getListKeyAction(keydown('x', { [modifier]: true }), ready)).toBe(
        null,
      )
    }
  })

  it('does nothing while typing in a field or under an overlay', () => {
    document.body.innerHTML = `
      <input id="input" /><textarea id="area"></textarea>
      <div contenteditable="true"><span id="rich">a</span></div>`
    for (const id of ['input', 'area', 'rich']) {
      const event = keydown('x', {}, document.getElementById(id))
      expect(getListKeyAction(event, ready)).toBeNull()
    }
    document.body.innerHTML = '<input id="box" type="checkbox" />'
    const box = document.getElementById('box')
    expect(getListKeyAction(keydown('Escape', {}, box), ready)).toBe('clear')
    const overlay = { ...ready, overlayOpen: true }
    expect(getListKeyAction(keydown('Escape'), overlay)).toBeNull()
  })

  it('needs a row under the cursor for x and a selection for . and Esc', () => {
    const noCursor = { ...ready, hasCursor: false }
    expect(getListKeyAction(keydown('x'), noCursor)).toBeNull()
    expect(getListKeyAction(keydown('X', { shiftKey: true }), noCursor)).toBe(
      null,
    )
    const noSelection = { ...ready, hasSelection: false }
    expect(getListKeyAction(keydown('.'), noSelection)).toBeNull()
    expect(getListKeyAction(keydown('Escape'), noSelection)).toBeNull()
    expect(getListKeyAction(keydown('x'), noSelection)).toBe('toggle')
  })

  it('sees an open dialog or menu', () => {
    document.body.innerHTML = '<div></div>'
    expect(isOverlayOpen()).toBe(false)
    document.body.innerHTML = '<div role="menu"></div>'
    expect(isOverlayOpen()).toBe(true)
    document.body.innerHTML = '<div role="dialog"></div>'
    expect(isOverlayOpen()).toBe(true)
  })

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
