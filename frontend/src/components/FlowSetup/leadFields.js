import { newSection } from '@/components/CustomizeDialog/layoutMoves'
import { call, createResource } from 'frappe-ui'

const DOCTYPE = 'CRM Lead'
const PART = 'Details'

/**
 * Makes site Custom Fields on CRM Lead, as Customize does (`save_form_layout`
 * `new_fields`), and places them in the lead's "More details" section, added
 * when the layout has none. `fields` are { key, label, fieldtype, options };
 * returns { key: fieldname }.
 */
export async function createLeadFields(fields) {
  if (!fields.length) return {}
  const layout = await createResource({
    url: 'crm.api.customize.get_form_layout',
    method: 'GET',
  }).fetch({ doctype: DOCTYPE, part: PART })
  const keys = fields.map((field) => field.key)
  const { sections, sectionName } = withMoreDetails(layout.sections, keys)
  const saved = await call('crm.api.customize.save_form_layout', {
    doctype: DOCTYPE,
    part: PART,
    sections,
    tabs: layout.tabs,
    new_fields: fields,
  })
  return getCreatedFieldnames(saved.sections, sectionName, keys)
}

/* The sections with `keys` at the end of "More details"; a new section when there is none. */
export function withMoreDetails(sections, keys) {
  const copy = JSON.parse(JSON.stringify(sections))
  const label = __('More details')
  let section = copy.find((entry) => entry.label === label)
  if (!section) {
    section = newSection({ label, tab: copy.at(-1)?.tab ?? '' })
    copy.push(section)
  }
  section.columns.at(-1).fields.push(...keys)
  return { sections: copy, sectionName: section.name }
}

/* The server puts each new field's fieldname where its key was: the column's last ones. */
export function getCreatedFieldnames(sections, sectionName, keys) {
  const section =
    sections.find((entry) => entry.name === sectionName) ??
    sections.find((entry) => entry.label === __('More details'))
  const placed = section?.columns.at(-1).fields.slice(-keys.length) ?? []
  if (placed.length !== keys.length) {
    throw new Error(__('The new fields were made, but could not be found'))
  }
  return Object.fromEntries(keys.map((key, index) => [key, placed[index]]))
}
