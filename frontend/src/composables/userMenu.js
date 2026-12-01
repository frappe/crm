import AvailabilityDot from '@/components/AvailabilityDot.vue'
import { availabilityStore } from '@/stores/availability'
import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { openSettings } from '@/composables/settings'
import { showTrialFeedbackModal } from '@/composables/modals'
import { useTrialCard } from '@/composables/trialCard'
import { useTelemetry } from '@framework/ui/telemetry'
import { useColorScheme } from 'frappe-ui'
import { computed, h, markRaw } from 'vue'

/**
 * The avatar menu's rows: `account` (My settings, Theme, Availability, Send feedback) and `logout`.
 * The sidebar's Dropdown and the phone's You sheet draw the same rows.
 */
export function useUserMenu() {
  const { logout } = sessionStore()
  const { getUser } = usersStore()
  const { colorScheme, setColorScheme } = useColorScheme()
  const availability = availabilityStore()

  const user = computed(() => getUser() || {})
  const { trial } = useTrialCard()
  const telemetry = useTelemetry()

  // Feedback is sent through Pulse, so it needs telemetry on
  const canSendFeedback = computed(
    () => !!trial.value && trial.value.state !== 'Ended' && telemetry.isEnabled,
  )

  const account = computed(() => [
    {
      label: __('My settings'),
      icon: 'lucide-circle-user',
      onClick: () => openSettings('profile'),
    },
    themeRow(),
    availabilityRow(),
    ...(canSendFeedback.value ? [feedbackRow] : []),
  ])

  const feedbackRow = {
    label: __('Send feedback'),
    icon: 'lucide-message-square',
    onClick: () => (showTrialFeedbackModal.value = true),
  }

  const logoutRow = {
    label: __('Log out'),
    icon: 'lucide-log-out',
    theme: 'red',
    onClick: () => logout.submit(),
  }

  function availabilityRow() {
    const current = availability.myStatus
    return {
      label: current ? __(current) : __('Availability'),
      icon: statusDot(current),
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
      { value: 'light', label: __('Light'), icon: 'lucide-sun' },
      { value: 'dark', label: __('Dark'), icon: 'lucide-moon' },
      { value: 'system', label: __('System'), icon: 'lucide-monitor' },
    ]
    return {
      label: __('Theme'),
      icon: 'lucide-sun-moon',
      submenu: schemes.map((scheme) => ({
        label: scheme.label,
        icon: scheme.icon,
        selected: colorScheme.value === scheme.value,
        onClick: () => setColorScheme(scheme.value),
      })),
    }
  }

  return { user, account, logout: logoutRow }
}

// The dot sits in a 16px box so the row's label lines up with the icon rows.
function statusDot(status) {
  return markRaw({
    render: () =>
      h('span', { class: 'grid size-4 place-items-center' }, [
        h(AvailabilityDot, { status }),
      ]),
  })
}
