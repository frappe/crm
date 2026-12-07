// A Kanban column's total: a value added up over every record of the column.

import {
  formatSummaryValue,
  getValueFields,
  getValueLabel,
} from '@/utils/summaryView'

/** The picker's choices: None, then Sum of each number field. */
export function getColumnTotalOptions(fields = []) {
  return [
    { label: __('None'), value: '' },
    ...getValueFields(fields).map((field) => ({
      label: __('Sum of {0}', [__(field.label)]),
      value: field.fieldname,
    })),
  ]
}

/** The total a picked option stands for: the sum of its field, or null for None. */
export function getPickedColumnTotal(fieldname) {
  return fieldname ? { function: 'sum', fieldname } : null
}

/** The picker's label for a total: "Sum of Deal value", or None. */
export function getColumnTotalLabel(columnTotal, fields = []) {
  if (!columnTotal?.fieldname) return __('None')
  return getValueLabel(columnTotal, fields)
}

/** Whether a column shows its total: never for 0 or no value, as in empty columns. */
export function isColumnTotalShown(number, info) {
  return !!info && number != null && Number(number) !== 0
}

/** A column's total as its header shows it; empty when the view shows none. */
export function formatColumnTotal(number, info) {
  if (!info) return ''
  return formatSummaryValue(number, info)
}
