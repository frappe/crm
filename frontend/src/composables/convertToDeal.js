import { useDocument } from '@/data/document'
import { getFieldsLayout } from '@/data/quickEntryLayout'
import { getMeta } from '@/stores/meta'
import { layoutFieldsOf } from '@/utils/fieldTransforms'

// What CRM Lead's Convert to deal (crm_lead/record.js) needs besides the action engine.

const leadDealFieldMap = { deal_owner: 'lead_owner' }
const skipPrefillFields = ['organization', 'status']

/** The deal's Required Fields layout, loaded with the lead page so Convert opens filled. */
export function loadConvertLayout() {
  getMeta('CRM Lead')
  return getFieldsLayout('CRM Deal', 'Required Fields')
}

/**
 * The convert form's starting values: each field of the deal's Required
 * Fields layout that the lead has, by the same fieldname, `deal_owner` from
 * `lead_owner`, or a custom field of the same label and type. The server
 * copies the same fields when it makes the deal.
 */
export function getDealValuesFromLead(lead) {
  const { doctypeMeta } = getMeta('CRM Lead')
  const leadFields = doctypeMeta.value?.fields || []
  const values = {}
  for (const field of layoutFieldsOf(loadConvertLayout().data || [])) {
    if (
      field.fieldtype === 'Table' ||
      skipPrefillFields.includes(field.fieldname)
    )
      continue
    const leadFieldname = getLeadFieldname(field, lead, leadFields)
    const value = leadFieldname && lead[leadFieldname]
    if (value != null && value !== '') values[field.fieldname] = value
  }
  return values
}

/**
 * Run an old-format CRM Lead script's `convertToDeal(lead, deal, close)`
 * before the convert, as the old Convert dialog did: it may change `deal`,
 * the values the convert sends. `close` does nothing: the form closes once
 * the deal is made.
 */
export async function runOldConvertHook(lead, deal) {
  const { getControllers, triggerConvertToDeal } = useDocument(
    'CRM Lead',
    lead.name,
  )
  const controllers = getControllers?.() || []
  if (!controllers.some((c) => c.convertToDeal || c.convert_to_deal)) return
  console.warn(
    'CRM Script: convertToDeal(lead, deal, close) is deprecated. Write a page script that sets header.convert.beforeRun(page, values) on CRM Lead.',
  )
  await triggerConvertToDeal(lead, deal, () => {})
}

function getLeadFieldname(field, lead, leadFields) {
  const mapped = leadDealFieldMap[field.fieldname]
  if (mapped) return mapped
  if (Object.hasOwn(lead, field.fieldname)) return field.fieldname
  if (!isCustomField(field)) return null
  const matches = leadFields.filter(
    (leadField) =>
      isCustomField(leadField) &&
      leadField.label === field.label &&
      leadField.fieldtype === field.fieldtype,
  )
  return matches.length === 1 ? matches[0].fieldname : null
}

function isCustomField(field) {
  return Boolean(
    field?.is_custom_field ||
      field?.custom ||
      field?.fieldname?.startsWith('custom_') ||
      field?.name === `${field?.parent}-${field?.fieldname}`,
  )
}
