// A copy of frappe-ui's useLongPress (frappe/frappe-ui#1423): swap to it once
// CRM's frappe-ui pin has it.
import { tryOnScopeDispose, unrefElement, useEventListener } from '@vueuse/core'
import { readonly, ref } from 'vue'

/** A move longer than this before the delay is a scroll or a swipe, not a press. */
const MOVE_TOLERANCE_PX = 10

/** Inline styles held on the target during a press, restored after. */
const PRESS_STYLES = [
  '-webkit-touch-callout',
  '-webkit-user-select',
  'user-select',
]

/**
 * Runs `onLongPress(pointerdownEvent)` once when a touch or pen press on
 * `target` is held for `delay` ms. A mouse is ignored: it has right-click.
 *
 * The press is cancelled by a move of more than 10 px, a scroll anywhere, a
 * `pointercancel`, a second finger, or lifting before the delay. While
 * pressed, the target shows no iOS callout, selects no text and opens no
 * native context menu. When the press fires, the phone vibrates briefly
 * (where supported) and the click that ends the press is swallowed, so the
 * target's tap handler does not also run.
 *
 * Returns `isPressing` (from the touch going down until the press fires, is
 * cancelled or is released) and `stop`, which removes the listener and ends
 * a press in progress. A component target is passed as a getter:
 * `() => comp.value?.$el`.
 */
export function useLongPress(target, onLongPress, options = {}) {
  const delay = options.delay ?? 400
  const isPressing = ref(false)
  let press = null

  function start(event) {
    if (event.pointerType === 'mouse') return
    // Another finger makes it a pinch, not a press.
    if (!event.isPrimary) return void press?.end()
    // A press whose release never came (its element was replaced under the
    // finger, so WebKit sends the pointerup nowhere) gives way to this one.
    press?.end()
    const element = unrefElement(target)
    if (!(element instanceof HTMLElement)) return
    isPressing.value = true
    press = new Press(event, element, delay, {
      onFire() {
        isPressing.value = false
        onLongPress(event)
      },
      onEnd() {
        isPressing.value = false
        press = null
      },
    })
  }

  const removeListener = useEventListener(
    () => unrefElement(target),
    'pointerdown',
    start,
    { passive: true },
  )

  function stop() {
    removeListener()
    press?.end()
  }

  tryOnScopeDispose(stop)

  return { isPressing: readonly(isPressing), stop }
}

/** One press, from pointerdown until release. Owns its timer, listeners and styles. */
class Press {
  fired = false
  savedStyles = []
  cleanups = []
  startClickGuardTimeout = null

  constructor(down, element, delay, callbacks) {
    this.down = down
    this.element = element
    this.callbacks = callbacks
    this.holdStyles()
    this.timer = setTimeout(() => this.fire(), delay)
    // Capture, so a child that stops propagation cannot hide the release.
    const capture = { capture: true }
    this.listen('pointermove', this.move, capture)
    this.listen('pointerup', this.release, capture)
    this.listen('pointercancel', this.release, capture)
    this.listen('scroll', this.cancel, { capture: true, passive: true })
    this.listen('contextmenu', blockContextMenu, capture)
  }

  /** Ends the press: removes its timer, listeners and styles. */
  end = () => {
    clearTimeout(this.timer)
    this.cleanups.forEach((cleanup) => cleanup())
    this.cleanups = []
    this.restoreStyles()
    this.startClickGuardTimeout?.()
    this.callbacks.onEnd()
  }

  fire() {
    this.fired = true
    // Guard from here, not from the release: `onLongPress` may stop this press.
    this.startClickGuardTimeout = swallowEndingClick()
    // Chrome refuses, and warns, before the page's first tap.
    if (navigator.userActivation?.hasBeenActive !== false) {
      navigator.vibrate?.(10)
    }
    this.callbacks.onFire()
  }

  move = (event) => {
    if (this.fired || event.pointerId !== this.down.pointerId) return
    const distance = Math.hypot(
      event.clientX - this.down.clientX,
      event.clientY - this.down.clientY,
    )
    if (distance > MOVE_TOLERANCE_PX) this.end()
  }

  cancel = () => {
    if (!this.fired) this.end()
  }

  release = (event) => {
    if (event.pointerId === this.down.pointerId) this.end()
  }

  holdStyles() {
    const { style } = this.element
    this.savedStyles = PRESS_STYLES.map((name) => [
      name,
      style.getPropertyValue(name),
      style.getPropertyPriority(name),
    ])
    for (const name of PRESS_STYLES) style.setProperty(name, 'none')
  }

  restoreStyles() {
    const { style } = this.element
    for (const [name, value, priority] of this.savedStyles) {
      if (value) style.setProperty(name, value, priority)
      else style.removeProperty(name)
    }
    this.savedStyles = []
  }

  listen(type, handler, options) {
    window.addEventListener(type, handler, options)
    this.cleanups.push(() => window.removeEventListener(type, handler, options))
  }
}

/** Android opens its own link menu on a held touch; the press owns it. */
function blockContextMenu(event) {
  event.preventDefault()
}

/** A click that ends a press comes within a frame or two of the release. */
const CLICK_GUARD_MS = 1000

/**
 * Swallows the click a browser may send after a fired press, and returns a
 * function that starts the guard's timeout once the press ends. Most browsers
 * send no click after a long touch, so the guard also ends on the next
 * pointerdown or keydown, or after `CLICK_GUARD_MS`, before it could eat a
 * click the user meant.
 */
function swallowEndingClick() {
  let timer
  const swallow = (event) => {
    event.preventDefault()
    event.stopPropagation()
    remove()
  }
  const remove = () => {
    clearTimeout(timer)
    window.removeEventListener('click', swallow, true)
    window.removeEventListener('pointerdown', remove, true)
    window.removeEventListener('keydown', remove, true)
  }
  window.addEventListener('click', swallow, true)
  window.addEventListener('pointerdown', remove, true)
  window.addEventListener('keydown', remove, true)
  return () => {
    timer = setTimeout(remove, CLICK_GUARD_MS)
  }
}
