import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTabDrop } from '@/components/CustomizeDialog/useTabDrop'

vi.mock('vue', async (importOriginal) => ({
  ...(await importOriginal()),
  onBeforeUnmount: () => {},
}))

describe('useTabDrop', () => {
  let tab, other, hooks, tabDrop
  const item = { dataset: { fieldname: 'status' } }
  const moveTo = (element, clientX = 0) => {
    document.elementFromPoint = () => element
    document.dispatchEvent(
      new MouseEvent('pointermove', { bubbles: true, clientX }),
    )
  }

  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML =
      '<div data-tab-name="more"><span>More</span></div><p>elsewhere</p>'
    tab = document.querySelector('span')
    other = document.querySelector('p')
    hooks = { open: vi.fn(), drop: vi.fn(), land: vi.fn() }
    tabDrop = useTabDrop(hooks)
    tabDrop.start()
  })
  afterEach(() => vi.useRealTimers())

  it('opens a tab the drag rests on, not one it passes over', () => {
    moveTo(tab)
    expect(tabDrop.target.value).toBe('more')
    expect(document.body.classList).toContain('customize-over-tab')
    vi.advanceTimersByTime(200)
    moveTo(other)
    vi.advanceTimersByTime(1000)
    expect(hooks.open).not.toHaveBeenCalled()
    // still moving along the name: no rest yet
    moveTo(tab, 0)
    vi.advanceTimersByTime(400)
    moveTo(tab, 20)
    vi.advanceTimersByTime(400)
    expect(hooks.open).not.toHaveBeenCalled()
    // a drift of a few pixels is still a rest
    moveTo(tab, 23)
    vi.advanceTimersByTime(200)
    expect(hooks.open).toHaveBeenCalledWith('more')
  })

  it('a release on a tab’s name drops there; elsewhere it lands', () => {
    moveTo(tab)
    tabDrop.end({ item })
    expect(hooks.drop).toHaveBeenCalledWith(item, 'more')
    expect(document.body.classList).not.toContain('customize-over-tab')

    tabDrop.start()
    moveTo(other)
    tabDrop.end({ item })
    expect(hooks.land).toHaveBeenCalledWith(item)
  })

  it('Esc drops nothing', () => {
    moveTo(tab)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    tabDrop.end({ item })
    expect(hooks.drop).not.toHaveBeenCalled()
    expect(hooks.land).not.toHaveBeenCalled()
  })
})
