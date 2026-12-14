import { describe, expect, it, vi } from 'vitest'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'

vi.mock('vue', async (importOriginal) => ({
  ...(await importOriginal()),
  onBeforeUnmount: () => {},
}))

describe('useSortDrag', () => {
  it('drags by the whole item, never from its options button', () => {
    const { options } = useSortDrag(() => {})
    expect(options.handle).toBe('[data-drag-handle]')
    expect(options.filter).toBe('[data-no-drag]')
    // a press on the options button still reaches its menu
    expect(options.preventOnFilter).toBe(false)
  })

  it('moves the items, unless Esc dropped the drag', () => {
    const onMove = vi.fn()
    const drag = useSortDrag(onMove)
    drag.onStart()
    drag.onUpdate([{ name: 'b' }, { name: 'a' }])
    drag.onEnd()
    expect(onMove).toHaveBeenCalledWith(['b', 'a'])

    onMove.mockClear()
    drag.onStart()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    drag.onUpdate([{ name: 'a' }, { name: 'b' }])
    drag.onEnd()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('takes the faded copy away before the drop, so a drop in place is no move', () => {
    const list = document.createElement('div')
    list.innerHTML = '<div data-name="a"></div><div data-name="b"></div>'
    const item = list.firstElementChild
    const drag = useSortDrag(() => {})
    drag.onStart({ item })
    expect(list.children).toHaveLength(3)
    // Sortable reads the drop index on the document, after the window
    let indexAtDrop = null
    const onDrop = () => (indexAtDrop = [...list.children].indexOf(item))
    document.addEventListener('pointerup', onDrop)
    document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    document.removeEventListener('pointerup', onDrop)
    expect(indexAtDrop).toBe(0)
    drag.onEnd()
  })
})
