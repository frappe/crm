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
  onBeforeUnmount,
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

// What the open pages keep at the window's foot: a record's writer band, a phone's bottom
// bars. The pill sits above one that reaches the window's bottom-right corner.
const bands = reactive(new Set())

/** Lists a page's writer band or bottom bar, so a minimized call's pill rises above it while `shown()`. */
export function useCallPillBand(element, shown) {
  const { top, left, right, width } = useElementBounding(element)
  const band = reactive({
    top,
    left,
    right,
    width,
    shown: computed(() => toValue(shown)),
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
      const reachesCorner =
        band.shown && band.width && band.right > pillLeft
      if (reachesCorner)
        lift = Math.max(lift, windowHeight.value - band.top + GAP)
    }
    return lift
  })

  const writer = useFloatingWriter()
  const right = computed(() => {
    const { left, top, width } = writer.value
    const coversCorner =
      width &&
      left < windowWidth.value - EDGE &&
      top < windowHeight.value - bandLift.value
    return coversCorner ? windowWidth.value - left + GAP * 2 : EDGE
  })

  const { height } = useElementBounding(pill)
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
  const { left, top, width } = useElementBounding(element)
  return computed(() => ({
    left: left.value,
    top: top.value,
    width: element.value ? width.value : 0,
  }))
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

  // Twilio's and Exotel's pills are both mounted: only the one showing owns the body's marks
  let owns = false
  const clear = () => {
    if (!owns) return
    owns = false
    delete document.body.dataset.callDeck
    document.body.style.removeProperty('--call-pill-bottom')
    document.body.style.removeProperty('--call-pill-height')
  }
  watchEffect(() => {
    if (!toValue(visible)) return clear()
    owns = true
    document.body.dataset.callDeck = fanned.value ? 'fanned' : 'folded'
    const body = document.body.style
    body.setProperty('--call-pill-bottom', `${bottom.value}px`)
    body.setProperty('--call-pill-height', `${Math.round(height.value)}px`)
  })
  onBeforeUnmount(() => {
    clearTimeout(foldTimer)
    clear()
  })
}
