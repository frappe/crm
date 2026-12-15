import { dayjsLocal } from 'frappe-ui'
import { formatDate } from '@/utils'
import { getSlaClock, getClockStart, getSlaTimeText } from '@/utils/slaClock'
import { describeStatusSource } from '@/utils/statusSource'
import { statusesStore } from '@/stores/statuses'
import { usersStore } from '@/stores/users'
import { useTelemetry } from '@framework/ui/telemetry'
import { useNow } from '@vueuse/core'
import { computed, reactive } from 'vue'

/** A clock state's tone; `color` is its dot's CRM colour, as getStatusDotProps reads it. */
export const SLA_TONES = {
  waiting: {
    text: 'text-ink-amber-8',
    bar: 'bg-surface-amber-6',
    color: 'amber',
  },
  overdue: { text: 'text-ink-red-7', bar: 'bg-surface-red-6', color: 'red' },
  late: { text: 'text-ink-red-7', bar: 'bg-surface-red-6', color: 'red' },
  met: { text: 'text-ink-green-7', bar: 'bg-surface-green-6', color: 'green' },
}

const START_LABELS = {
  Email: (time) => __('Customer emailed {0}', [time]),
  WhatsApp: (time) => __('Customer messaged on WhatsApp {0}', [time]),
  Message: (time) => __('Customer wrote {0}', [time]),
  Created: (time) => __('Created {0}', [time]),
}

/** The statuses the SLA's status menu picks from, `current` selected; a pick calls `onPick(status)`. */
export function getSlaStatusPicks(current, onPick) {
  const { communicationStatuses } = statusesStore()
  const { capture } = useTelemetry()
  return (communicationStatuses.data || []).map((status) => ({
    label: status.name,
    selected: status.name === current,
    onClick: () => {
      capture('sla_status_change')
      onPick(status.name)
    },
  }))
}

/** The SLA section's palette command: its status menu as a second step. */
export function getSlaStatusCommands(current, onPick) {
  return [
    {
      label: __('Change SLA status'),
      icon: 'lucide-timer',
      note: current,
      keywords: 'communication open replied',
      items: () =>
        getSlaStatusPicks(current, onPick).map((pick) => ({
          label: pick.label,
          checked: pick.selected,
          run: pick.onClick,
        })),
    },
  ]
}

/** "First response due Dec 8, 4:27 PM", or "Next reply due …" on a rolling clock. */
export function getSlaDueText(clock) {
  const label = clock.isRolling
    ? __('Next reply due {0}')
    : __('First response due {0}')
  return label.replace('{0}', formatDate(clock.dueAt, 'MMM D, h:mm A'))
}

/**
 * The state SLAIcon draws: the clock's, else one read from a status with no deadline
 * (Fulfilled is met; Failed is late once answered, else overdue).
 */
export function getSlaIconState(record, clock) {
  if (clock) return clock.state
  if (record.sla_status === 'Fulfilled') return 'met'
  if (record.sla_status === 'Failed') {
    return record.first_responded_on ? 'late' : 'overdue'
  }
  return ''
}

/** The SLA clock and status texts of a lead or deal, shared by the desktop section and the phone row. */
export function useSlaStatus(data, onPick) {
  const { getUser } = usersStore()
  const now = useNow({ interval: 30 * 1000 })
  const parse = (value) => dayjsLocal(value).toDate()

  const clock = computed(() => getSlaClock(data.value, now.value, parse))
  const tone = computed(
    () => SLA_TONES[clock.value?.state] || SLA_TONES.waiting,
  )
  const isReplied = computed(() => ['met', 'late'].includes(clock.value?.state))

  /** "9:12 AM" today, "tomorrow, 10:00 AM", else "Dec 5, 9:12 AM", in the user's time zone. */
  function formatClockTime(date) {
    const day = dayjsLocal(date)
    const today = dayjsLocal(now.value)
    const time = day.format('h:mm A')
    if (day.isSame(today, 'day')) return time
    if (day.isSame(today.add(1, 'day'), 'day'))
      return __('tomorrow, {0}', [time])
    return day.format('MMM D, h:mm A')
  }

  const source = computed(() => {
    const { communication_status_source, communication_status_set_by } =
      data.value
    const userName = communication_status_set_by
      ? getUser(communication_status_set_by).full_name
      : ''
    const described = describeStatusSource(
      communication_status_source,
      userName,
    )
    if (!described) return null
    const user = described.isByHand ? communication_status_set_by : null
    return { ...described, user, userName }
  })

  /** The menu's top line: how the status was set, and since when. */
  const setLine = computed(() => {
    if (!source.value) return null
    const at = formatClockTime(data.value.communication_status_set_on)
    if (source.value.isByHand) {
      return {
        title: __('Set by hand by {0}', [source.value.userName]),
        detail: __('{0} · until the next message', [at]),
      }
    }
    return {
      title: __('Set automatically'),
      detail: `${source.value.label} · ${at}`,
    }
  })

  /** The clock's name, kept after the reply: "Met in 42m" and the check say it is done. */
  const label = computed(() =>
    clock.value?.isRolling ? __('Next reply') : __('First response'),
  )

  const timeText = computed(() => getSlaTimeText(clock.value))
  const dueText = computed(() => getSlaDueText(clock.value))

  /** Where the clock stands: "Due 11:12 AM", "Was due 11:12 AM", "Replied 9:37 AM". */
  const deadlineText = computed(() => {
    const { state, dueAt, endAt } = clock.value
    if (state === 'waiting') return __('Due {0}', [formatClockTime(dueAt)])
    if (state === 'overdue') return __('Was due {0}', [formatClockTime(dueAt)])
    return __('Replied {0}', [formatClockTime(endAt)])
  })

  /** The left caption names what started the clock. */
  const startText = computed(() => {
    const start = getClockStart(data.value, clock.value, parse)
    return START_LABELS[start](formatClockTime(clock.value.startAt))
  })

  /** The right caption: the deadline, or who replied. */
  const endText = computed(() => {
    const isOurReply = source.value && !source.value.isCustomer
    if (isReplied.value && isOurReply) return source.value.label
    return deadlineText.value
  })

  const endTooltip = computed(() =>
    isReplied.value && setLine.value
      ? `${setLine.value.title}: ${setLine.value.detail}`
      : '',
  )

  const picks = computed(() =>
    getSlaStatusPicks(data.value.communication_status, onPick),
  )

  return reactive({
    picks,
    clock,
    tone,
    source,
    setLine,
    label,
    timeText,
    dueText,
    deadlineText,
    startText,
    endText,
    endTooltip,
    footerText: __('Their messages set Open, our replies set Replied.'),
  })
}
