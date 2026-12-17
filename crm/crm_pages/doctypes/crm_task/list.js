import TaskIcon from '@/components/Icons/TaskIcon.vue'
import { useCrmOnboarding } from '@/composables/onboarding'
import { createInDialog } from '@/utils/recordDialog'
import { formatTaskDue } from '@/utils/task'
import { useTelemetry } from '@framework/ui/telemetry'
import { markRaw } from 'vue'

// How a task's status, priority and due date draw, in the list and on a card.
// The icons are CRM's own (components/Icons/appIcons.js).
export const TASK_COLUMNS = {
  status: {
    format: (value) => __(value),
    icon: {
      Backlog: 'crm-task-backlog',
      Todo: 'crm-task-todo',
      'In Progress': 'crm-task-in-progress',
      Done: 'crm-task-done',
      Canceled: 'crm-task-canceled',
    },
  },
  priority: {
    format: (value) => __(value),
    icon: {
      Low: 'crm-priority-low',
      Medium: 'crm-priority-medium',
      High: 'crm-priority-high',
    },
  },
  // the day, such as "10 Dec"; the full date and time on hover
  due_date: {
    format: (value, row) => formatTaskDue(row, 'day'),
    icon: (value) => (value ? 'lucide-calendar' : null),
    tooltip: (value, row) => formatTaskDue(row, 'long'),
  },
}

// A task opens and is created in its dialog over the list (views.json), which
// stays on the list after Create
export default {
  columns: TASK_COLUMNS,
  create: (page, values) => createInDialog('CRM Task', values, onCreated),
  emptyState: {
    title: () => __('No tasks yet'),
    description: () =>
      __(
        'Tasks are to-dos for you and your team, like a follow-up call or sending a quote. Add them here or from a lead or deal.',
      ),
    docsLink: 'https://docs.frappe.io/crm/task',
    icon: markRaw(TaskIcon),
  },
}

function onCreated() {
  useCrmOnboarding().completeStep('create_first_task')
  useTelemetry().capture('task_created')
}
