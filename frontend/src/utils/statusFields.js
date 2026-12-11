import { statusesStore } from '@/stores/statuses'

// the status doctypes whose Link field a form draws as a Select with each status's color
const STATUS_DOCTYPES = { 'CRM Lead Status': 'lead', 'CRM Deal Status': 'deal' }

/**
 * A form's layout `tabs` with each Link field to a lead or deal status drawn
 * as the record page draws its status: a Select of the statuses in order,
 * with the color of `doc`'s value as its prefix.
 */
export function withStatusSelects(tabs, doc = {}) {
  if (!tabs?.length || !hasStatusField(tabs)) return tabs
  const { statusOptions, getLeadStatus, getDealStatus } = statusesStore()
  const getStatus = { lead: getLeadStatus, deal: getDealStatus }
  const toSelect = (field) => {
    const kind = field.fieldtype === 'Link' && STATUS_DOCTYPES[field.options]
    if (!kind) return field
    const options = statusOptions(kind)
    if (!options.length) return field
    return {
      ...field,
      fieldtype: 'Select',
      options,
      prefix: getStatus[kind](doc[field.fieldname])?.color,
    }
  }
  return tabs.map((tab) => ({
    ...tab,
    sections: (tab.sections || []).map((section) => ({
      ...section,
      columns: (section.columns || []).map((column) => ({
        ...column,
        fields: (column.fields || []).map(toSelect),
      })),
    })),
  }))
}

function hasStatusField(tabs) {
  return tabs.some((tab) =>
    (tab.sections || []).some((section) =>
      (section.columns || []).some((column) =>
        (column.fields || []).some((field) => STATUS_DOCTYPES[field?.options]),
      ),
    ),
  )
}
