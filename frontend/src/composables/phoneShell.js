import { computed, onBeforeUnmount, ref, watch } from 'vue'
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
