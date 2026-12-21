import { isPhone } from '@/composables/phoneLayout'
import { emailWriterState } from '@framework/ui/components/Composer'
import {
  useElementBounding,
  useEventListener,
  useWindowSize,
} from '@vueuse/core'
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  reactive,
  ref,
  shallowRef,
  toValue,
  watch,
  watchEffect,
} from 'vue'

/** The pill's gap to the window's edges, as the email writer's pill (Tailwind's 6). */
const EDGE = 24
const PILL_WIDTH = 320
const GAP = 8
/** How long the pointer may be off the deck before it folds again. */
const FOLD_DELAY = 200

// What the open pages keep at the window's foot: a record's writer band, a list's footer,
// a phone's bottom bars. The pill sits above one that reaches the window's bottom-right corner.
const bands = reactive(new Set())

/** Lists a page's writer band, footer or bottom bar, so a minimized call's pill rises above it while `shown()`. */
export function useCallPillBand(element, shown) {
  const { top, bottom, left, right, width } = useElementBounding(element)
  // a page kept alive but out of view keeps its last bounds
  const active = ref(true)
  onDeactivated(() => (active.value = false))
  onActivated(() => (active.value = true))
  const band = reactive({
    top,
    bottom,
    left,
    right,
    width,
    shown: computed(() => active.value && toValue(shown)),
  })
  bands.add(band)
  onBeforeUnmount(() => bands.delete(band))
}

/**
 * Places the minimized call's pill while `visible()`: the window's bottom-right corner,
 * above a writer band that reaches it, left of an open floating email writer that covers
 * it. A minimized email pill in the same corner folds behind it as a deck; the pointer on
 * the deck fans it out. Returns the pill's style.
 */
export function useCallPillPlace(pill, visible) {
  const { width: windowWidth, height: windowHeight } = useWindowSize()
  const fanned = ref(false)

  const bandLift = computed(() => {
    const pillLeft = windowWidth.value - EDGE - PILL_WIDTH
    let lift = EDGE
    for (const band of bands) {
      // a band higher up the page, as a footer in a preview, is not in the pill's way
      const reachesCorner =
        band.shown &&
        band.width &&
        band.right > pillLeft &&
        band.bottom > windowHeight.value - EDGE
      if (reachesCorner)
        lift = Math.max(lift, windowHeight.value - band.top + GAP)
    }
    return lift
  })

  const { height } = useElementBounding(pill)
  const writer = useFloatingWriter()
  const right = computed(() => {
    const { left, right, bottom, width } = writer.value
    const pillLeft = windowWidth.value - EDGE - PILL_WIDTH
    const pillTop = windowHeight.value - bandLift.value - height.value
    const coversPill = width && right > pillLeft && bottom > pillTop
    if (!coversPill) return EDGE
    // a writer too wide to pass leaves the pill at the window's left edge, over it
    return Math.min(windowWidth.value - left + GAP * 2, pillLeft)
  })

  useDeck(visible, fanned, bandLift, height)

  // a phone's bar spans the width, as the email pill does (CallPill's classes)
  return computed(() => ({
    bottom: `${bandLift.value}px`,
    right: isPhone.value ? undefined : `${right.value}px`,
  }))
}

// The email writer's floating window while it shows (not docked, not minimized).
function useFloatingWriter() {
  const element = shallowRef(null)
  watch(
    () => emailWriterState.open && emailWriterState.floating,
    async (floating) => {
      await nextTick()
      element.value = floating
        ? document.querySelector('body > [data-email-window]')
        : null
    },
    { immediate: true },
  )
  const { left, right, bottom, width } = useElementBounding(element)
  return computed(() => ({
    left: left.value,
    right: right.value,
    bottom: bottom.value,
    width: element.value ? width.value : 0,
  }))
}

const deckOwner = shallowRef(null)

function clearDeck() {
  deckOwner.value = null
  delete document.body.dataset.callDeck
  document.body.style.removeProperty('--call-pill-bottom')
  document.body.style.removeProperty('--call-pill-height')
}

// A minimized email pill folds behind the call's pill; the pointer on either fans them
// out. CallPill.vue's style reads the body's data-call-deck and the two variables.
function useDeck(visible, fanned, bottom, height) {
  let foldTimer
  useEventListener(document, 'pointerover', (event) => {
    if (!toValue(visible)) return
    const onDeck = event.target.closest?.('[data-call-pill], [data-email-pill]')
    clearTimeout(foldTimer)
    if (onDeck) fanned.value = true
    else foldTimer = setTimeout(() => (fanned.value = false), FOLD_DELAY)
  })

  // Twilio's and Exotel's pills are both mounted: one showing owns the body's marks, and
  // hands them to the other when it hides
  const token = Symbol('call pill')
  watchEffect(() => {
    const shown = toValue(visible)
    if (shown && !deckOwner.value) deckOwner.value = token
    if (deckOwner.value != token) return
    if (!shown) return clearDeck()
    document.body.dataset.callDeck = fanned.value ? 'fanned' : 'folded'
    const body = document.body.style
    body.setProperty('--call-pill-bottom', `${bottom.value}px`)
    body.setProperty('--call-pill-height', `${Math.round(height.value)}px`)
  })
  onBeforeUnmount(() => {
    clearTimeout(foldTimer)
    if (deckOwner.value == token) clearDeck()
  })
}
