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
})
