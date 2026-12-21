// When a menu item's action runs (components/GenericRecord/customize/menuFocus.js):
// after the menu, or a phone's bottom sheet, has given the focus back.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'

function element(html) {
  const host = document.createElement('div')
  host.innerHTML = html
  document.body.append(host)
  return host
}

function focusOn(target) {
  target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('afterMenuCloses', () => {
  it("runs once the focus is back on the menu's trigger", () => {
    const host = element('<button aria-haspopup="menu">⋯</button><input />')
    const callback = vi.fn()
    afterMenuCloses(callback)

    focusOn(host.querySelector('input'))
    expect(callback).not.toHaveBeenCalled()
    focusOn(host.querySelector('button'))
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('waits for a bottom sheet to give the focus back outside it', () => {
    const host = element(
      '<button>⋯</button><div class="bottom-sheet-content"><button>Add a note</button></div>',
    )
    const callback = vi.fn()
    afterMenuCloses(callback)

    focusOn(host.querySelector('.bottom-sheet-content button'))
    expect(callback).not.toHaveBeenCalled()
    focusOn(host.querySelector('button'))
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('runs after the wait when no focus comes back, longer for a sheet', () => {
    vi.useFakeTimers()
    const menu = vi.fn()
    afterMenuCloses(menu)
    vi.advanceTimersByTime(120)
    expect(menu).toHaveBeenCalledTimes(1)

    element('<div class="bottom-sheet-content"></div>')
    const sheet = vi.fn()
    afterMenuCloses(sheet)
    vi.advanceTimersByTime(120)
    expect(sheet).not.toHaveBeenCalled()
    vi.advanceTimersByTime(480)
    expect(sheet).toHaveBeenCalledTimes(1)
  })
})
