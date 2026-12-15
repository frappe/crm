import { getLinkTitle } from '@/data/linkTitles'
import { formatDate } from '@/utils'

// formatDate's onlyDate and onlyTime, per type: the site's date and time formats
const DATE_PARTS = {
  Date: [true, false],
  Datetime: [true, true],
  Time: [false, true],
}

/** The text a field shows for the record behind the dialog, as the page shows it: a Link's title, a date in the site's format. */
export function getFieldText(field, doc, titles) {
  const value = doc?.[field.fieldname]
  if (value === undefined || value === null || value === '') return ''
  if (field.fieldtype === 'Link' || field.fieldtype === 'Dynamic Link')
    return getLinkTitle(titles, field, doc) || ''
  if (typeof value === 'object') return ''
  if (DATE_PARTS[field.fieldtype])
    return formatDate(value, '', ...DATE_PARTS[field.fieldtype])
  return String(value)
}
