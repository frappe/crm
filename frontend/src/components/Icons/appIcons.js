import TaskPriorityIcon from '@/components/Icons/TaskPriorityIcon.vue'
import TaskStatusIcon from '@/components/Icons/TaskStatusIcon.vue'
import { markRaw } from 'vue'

const priority = (value) => ({
  component: markRaw(TaskPriorityIcon),
  props: { priority: value },
})
const status = (value) => ({
  component: markRaw(TaskStatusIcon),
  props: { status: value },
})

/**
 * CRM's own icons, which a script names as it names a lucide one, such as a
 * list column's `icon: { High: 'crm-priority-high' }`.
 */
export const APP_ICONS = {
  'crm-priority-low': priority('Low'),
  'crm-priority-medium': priority('Medium'),
  'crm-priority-high': priority('High'),
  'crm-task-backlog': status('Backlog'),
  'crm-task-todo': status('Todo'),
  'crm-task-in-progress': status('In Progress'),
  'crm-task-done': status('Done'),
  'crm-task-canceled': status('Canceled'),
}
