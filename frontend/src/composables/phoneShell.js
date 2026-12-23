import { useElementSize } from '@vueuse/core'
import {
  computed,
  onBeforeUnmount,
  ref,
  shallowReactive,
  watch,
  watchEffect,
} from 'vue'
import { isPhone } from '@/composables/phone'

// Pages that cover the phone's bottom bar (a record page, a selection bar) register here.
const hiders = ref(new Set())
let nextHiderId = 0

/** True while the phone's bottom bar (Menu · Search · Notifications · You) should not show. */
export const isPhoneBarHidden = computed(() => hiders.value.size > 0)

/** Hides the phone's bottom bar while `isHidden()` is true and the component is mounted. */
export function useHidePhoneBar(isHidden = () => true) {
  const id = ++nextHiderId
  const set = (hidden) => {
    const next = new Set(hiders.value)
    if (hidden) next.add(id)
    else next.delete(id)
    hiders.value = next
  }
  watch(() => isPhone.value && Boolean(isHidden()), set, { immediate: true })
  onBeforeUnmount(() => set(false))
}

// the heights of the bars at the phone's foot; one that does not show has none
const barHeights = shallowReactive(new Set())

// read by frappe-ui's ToastProvider
watchEffect(() => {
  const height = Math.max(0, ...[...barHeights].map((each) => each.value))
  document.documentElement.style.setProperty(
    '--toast-offset-bottom',
    `${height}px`,
  )
})

/** Shows toasts above `bar`, a bar at the phone's foot, so one that stays never covers it. */
export function useToastsAbovePhoneBar(bar) {
  const { height } = useElementSize(bar, undefined, { box: 'border-box' })
  barHeights.add(height)
  onBeforeUnmount(() => barHeights.delete(height))
}
