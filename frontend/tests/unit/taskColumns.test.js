// The Tasks list's and kanban's cells (TASK_COLUMNS in doctypes/crm_task/list.js) and
// CRM's own icons they name.
import { APP_ICONS } from '@/components/Icons/appIcons'
import { TASK_COLUMNS } from '@pages/doctypes/crm_task/list'
import { formatCell, getCellProperty } from '@/utils/pageExtensions'
import taskMeta from '../../../crm/fcrm/doctype/crm_task/crm_task.json'

const cell = (fieldname) => ({ fieldname, ...TASK_COLUMNS[fieldname] })

function getOptions(fieldname) {
  const field = taskMeta.fields.find((f) => f.fieldname === fieldname)
  return field.options.split('\n')
}

describe('Task columns', () => {
  it.each(['status', 'priority'])(
    'name a CRM icon for each %s option, and only those',
    (fieldname) => {
      const icons = TASK_COLUMNS[fieldname].icon
      expect(Object.keys(icons).sort()).toEqual(getOptions(fieldname).sort())
      for (const name of Object.values(icons)) {
        expect(APP_ICONS, name).toHaveProperty(name)
      }
    },
  )

  it('draw priority with every bar, as CRM draws it', () => {
    const { component, props } = APP_ICONS['crm-priority-low']
    expect(component.__name).toBe('TaskPriorityIcon')
    expect(props).toEqual({ priority: 'Low' })
    expect(
      getCellProperty(cell('priority'), 'icon', { priority: 'High' }),
    ).toBe('crm-priority-high')
  })

  it('draw the due day with a calendar, and the full date on hover', () => {
    const due = cell('due_date')
    const allDay = { due_date: '2026-12-10', all_day: 1 }
    expect(formatCell(due, allDay)).toBe('10 Dec')
    expect(getCellProperty(due, 'icon', allDay)).toBe('lucide-calendar')
    expect(getCellProperty(due, 'tooltip', allDay)).toBe('Thu, Dec 10, 2026')

    const timed = { due_date: '2026-12-10 15:30:00', all_day: 0 }
    expect(formatCell(due, timed)).toBe('10 Dec')
    expect(getCellProperty(due, 'tooltip', timed)).toMatch(
      /^Thu, Dec 10, 2026 \| \d\d:\d\d [ap]m$/,
    )
  })

  it('leave a task with no due date blank', () => {
    const due = cell('due_date')
    expect(formatCell(due, { due_date: null })).toBe('')
    expect(getCellProperty(due, 'icon', { due_date: null })).toBeNull()
  })
})
