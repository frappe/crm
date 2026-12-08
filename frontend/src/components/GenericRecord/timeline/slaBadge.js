import { shortDuration } from '@/utils/home'
import { dayjs, dayjsLocal } from 'frappe-ui'

/**
 * The badge on an SLA row, or null: how long a missed deadline is past due,
 * or the time left to an open deadline (the first response, or a rolling
 * reply). A late response's text already says how late. `due` is in the
 * system time zone.
 */
export function getSlaBadge(sla, now = dayjs()) {
  const { event, late_by, due, responded_on } = sla
  if (event === 'overdue' && late_by != null) {
    return {
      label: __('Missed by {0}', [shortDuration(late_by)]),
      theme: 'red',
    }
  }
  const secondsLeft = due ? dayjsLocal(due).diff(now, 'second') : 0
  if (secondsLeft <= 0) return null
  const left = shortDuration(secondsLeft)
  if (event === 'reply_due') {
    return { label: __('Reply due in {0}', [left]), theme: 'amber' }
  }
  if (event !== 'started' || responded_on) return null
  return { label: __('Due in {0}', [left]), theme: 'amber' }
}
