import AvailabilityDot from '@/components/AvailabilityDot.vue'
import { availabilityStore } from '@/stores/availability'
import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { openSettings } from '@/composables/settings'
import { useColorScheme } from 'frappe-ui'
import { computed, h, markRaw } from 'vue'

/**
 * The avatar menu's rows: `account` (My settings, Theme, Availability) and `logout`.
 * The sidebar's Dropdown, the phone's You sheet and the command palette draw
 * the same rows. `name` is a row's own name when its label shows its value;
 * `keywords` are other words the palette finds a row by.
 */
export function useUserMenu() {
  const { logout } = sessionStore()
  const { getUser } = usersStore()
  const { colorScheme, setColorScheme } = useColorScheme()
  const availability = availabilityStore()

  const user = computed(() => getUser() || {})

  const account = computed(() => [
    {
      label: __('My settings'),
      icon: 'lucide-circle-user',
      keywords: 'account preferences',
      onClick: () => openSettings('profile'),
    },
    themeRow(),
    availabilityRow(),
  ])

  const logoutRow = {
    label: __('Log out'),
    icon: 'lucide-log-out',
    theme: 'red',
    keywords: 'sign out logout exit',
    onClick: () => logout.submit(),
  }

  function availabilityRow() {
    const current = availability.myStatus
    return {
      label: current ? __(current) : __('Availability'),
      name: __('Availability'),
      icon: statusDot(current),
      keywords: 'status away busy online offline',
      condition: () => availability.enabledStatuses.length > 0,
      submenu: availability.enabledStatuses.map((status) => ({
        label: __(status.name),
        icon: statusDot(status.name),
        selected: status.name === current,
        onClick: () => availability.setMyStatus(status.name),
      })),
    }
  }

  function themeRow() {
    const schemes = [
      {
        value: 'light',
        label: __('Light'),
        icon: 'lucide-sun',
        keywords: 'light mode day',
      },
      {
        value: 'dark',
        label: __('Dark'),
        icon: 'lucide-moon',
        keywords: 'dark mode night',
      },
      {
        value: 'system',
        label: __('System'),
        icon: 'lucide-monitor',
        keywords: 'system mode auto',
      },
    ]
    return {
      label: __('Theme'),
      icon: 'lucide-sun-moon',
      keywords: 'appearance dark mode light mode',
      submenu: schemes.map((scheme) => ({
        label: scheme.label,
        icon: scheme.icon,
        keywords: scheme.keywords,
        selected: colorScheme.value === scheme.value,
        onClick: () => setColorScheme(scheme.value),
      })),
    }
  }

  return { user, account, logout: logoutRow }
}

// The dot sits in a box the size its menu gives icons (the class falls through),
// so the row's label lines up with the icon rows.
function statusDot(status) {
  return markRaw({
    render: () =>
      h('span', { class: 'grid shrink-0 place-items-center' }, [
        h(AvailabilityDot, { status }),
      ]),
  })
}
