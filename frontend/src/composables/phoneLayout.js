import { useMediaQuery } from '@vueuse/core'

/** True below Tailwind's `sm` breakpoint, where CRM draws its phone layout. */
export const isPhone = useMediaQuery('(max-width: 639.98px)')

/** True where the main pointer cannot hover (a finger): hover cards open on a tap instead. */
export const isTouch = useMediaQuery('(hover: none)')
