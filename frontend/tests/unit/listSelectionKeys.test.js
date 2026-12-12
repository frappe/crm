import { effectScope, ref } from 'vue'
import { useListSelectionKeys } from '@/composables/listSelectionKeys'

vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))
vi.mock('@/utils/dialogs', () => ({ isDialogOpen: () => false }))

function press(key, init = {}, target = document.body) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  })
  target.dispatchEvent(event)
  return event
}

let scope
let selection
let actions
function setup() {
  selection = ref([])
  actions = { assign: vi.fn(), delete: vi.fn() }
  scope = effectScope()
  scope.run(() =>
    useListSelectionKeys({
      selection,
      rowNames: () => ['a', 'b', 'c'],
      getActions: () => [
        { key: 'assign', onClick: actions.assign },
        { key: 'delete', onClick: actions.delete },
      ],
      hasMenu: () => true,
      openMenu: () => {},
    }),
  )
}

beforeEach(() => {
  document.body.innerHTML = '<input id="field" />'
  setup()
})
afterEach(() => scope.stop())

const field = () => document.getElementById('field')

describe('list selection keys', () => {
  it('⌘A / Ctrl+A selects every loaded row, outside a field only', () => {
    const inField = press('a', { metaKey: true }, field())
    expect(inField.defaultPrevented).toBe(false)
    expect(selection.value).toEqual([])
    expect(press('a', { ctrlKey: true }).defaultPrevented).toBe(true)
    expect(selection.value).toEqual(['a', 'b', 'c'])
  })

  it('A assigns the selection, and does nothing without one', () => {
    press('a')
    expect(actions.assign).not.toHaveBeenCalled()
    selection.value = ['b']
    press('a', {}, field())
    expect(actions.assign).not.toHaveBeenCalled()
    press('a')
    expect(actions.assign).toHaveBeenCalledOnce()
  })

  it('⌘⌫ and Ctrl+Delete delete the selection; in a field they stay the browser’s', () => {
    selection.value = ['a']
    expect(
      press('Backspace', { metaKey: true }, field()).defaultPrevented,
    ).toBe(false)
    expect(actions.delete).not.toHaveBeenCalled()
    press('Backspace', { metaKey: true })
    press('Delete', { ctrlKey: true })
    expect(actions.delete).toHaveBeenCalledTimes(2)
  })

  it('keeps ⌘A and ⌘⌫ out of an open menu or popover', () => {
    selection.value = ['a']
    document.body.innerHTML += '<div role="menu"></div>'
    press('Backspace', { metaKey: true })
    press('a', { metaKey: true })
    expect(actions.delete).not.toHaveBeenCalled()
    expect(selection.value).toEqual(['a'])
  })

  it('Esc clears the selection', () => {
    selection.value = ['a', 'b']
    press('Escape')
    expect(selection.value).toEqual([])
  })
})
