import { openTaskForm, useFollowUpChange } from '@/composables/followUp'
import { getRecordTasks, reloadRecordActivities } from '@/data/recordActivities'
import { formatTaskDue, followUpPresets, nextFollowUp } from '@/utils/task'
import { dayjs } from 'frappe-ui'

/**
 * The Next step section's palette commands, as its Done, Reschedule and
 * task row do: none while the record has no next step (Follow up adds one).
 */
export function getNextStepCommands({ doctype, docname }) {
  const task = nextFollowUp(getRecordTasks(doctype, docname))
  if (!task) return []
  const reload = () => reloadRecordActivities(doctype, docname)
  const { markDone, reschedule } = useFollowUpChange(reload)
  const note = `${task.title} · ${formatTaskDue(task)}`
  return [
    {
      label: __('Mark next step done'),
      icon: 'lucide-circle-check',
      note,
      keywords: 'task follow up complete',
      run: () => markDone(task),
    },
    {
      label: __('Reschedule next step'),
      icon: 'lucide-calendar-sync',
      note,
      keywords: 'task follow up due date postpone',
      items: followUpPresets().map((preset) => ({
        label: preset.label,
        note: dayjs(preset.date).format('ddd, D MMM'),
        run: () => reschedule(task, preset.date),
      })),
    },
    {
      label: __('Open next step'),
      icon: 'lucide-calendar-clock',
      note,
      keywords: 'task follow up',
      run: () => openTaskForm(task, reload),
    },
  ]
}
