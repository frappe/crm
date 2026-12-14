import { getLinkTitle } from '@/data/linkTitles'

/** The text a field shows for the record behind the dialog, as the page shows it: a Link's title, not its name. */
export function getFieldText(field, doc, titles) {
  const value = doc?.[field.fieldname]
  if (value === undefined || value === null || value === '') return ''
  if (field.fieldtype === 'Link' || field.fieldtype === 'Dynamic Link')
    return getLinkTitle(titles, field, doc) || ''
  if (typeof value === 'object') return ''
  return String(value)
}
