import { getReferenceAction } from '@pages/doctypes/referenceAction'
import { fromAllDayDueDate, toAllDayDueDate } from '@/utils/task'

export default {
  header: { 'Redirect Action': getReferenceAction() },
  fields: {
    due_date: { fieldtype: (page) => (page.doc.all_day ? 'Date' : 'Datetime') },
    all_day: {
      onChange: (page) => {
        page.doc.due_date = page.doc.all_day
          ? toAllDayDueDate(page.doc.due_date)
          : fromAllDayDueDate(page.doc.due_date)
      },
    },
  },
}
