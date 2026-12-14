import { useMediaQuery } from '@vueuse/core'

/** True below Tailwind's `sm` breakpoint, where CRM draws its phone layout. */
export const isPhone = useMediaQuery('(max-width: 639.98px)')
