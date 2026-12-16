import { _eval } from '@/utils/expressions'
import { truthy } from '@/utils/formConditions'
import { getSessionUser } from '@/utils/session'

/**
 * Safely parse link_filters which can be a JSON string or already an object.
 * Returns the parsed filters in the `{ fieldname: [operator, value] }` form
 * expected by `frappe.desk.search.search_link`, or null.
 *
 * Frappe stores link_filters as a list of tuples
 * (`[["User", "user_type", "=", "System User"]]`), so list input is
 * converted to the mapping form — same as Desk's `parse_filters()`.
 */
export function parseLinkFilters(linkFilters, context = {}) {
  if (!linkFilters) return null
  if (typeof linkFilters === 'object') {
    return normalizeLinkFilters(linkFilters, context)
  }
  try {
    return normalizeLinkFilters(JSON.parse(linkFilters), context)
  } catch {
    return null
  }
}

/**
 * Convert list-form link filters to the mapping form.
 * Accepts `[doctype, fieldname, operator, value]` (the stored format,
 * where `doctype` may be a dynamic-link descriptor object) or
 * `[fieldname, operator, value]`. Non-list input is returned as-is.
 *
 * `eval:` values are evaluated against `context.doc` / `context.parent`
 * (same as Desk's `parse_filters()`). The CRM frontend has no `frappe` global,
 * so expressions only get `frappe.session.user`. A condition whose expression
 * cannot be evaluated is skipped rather than sent to the server as a literal string.
 *
 * @param {Array|object} linkFilters
 * @param {object} [context]
 * @param {object} [context.doc] - the document the field belongs to
 * @param {object} [context.parent] - parent document, for grid rows
 */
export function normalizeLinkFilters(linkFilters, context = {}) {
  if (!Array.isArray(linkFilters)) return linkFilters

  const { doc, parent } = context
  const filters = {}
  for (const condition of linkFilters) {
    if (!Array.isArray(condition)) continue
    let [fieldname, operator, value] =
      condition.length >= 4 ? condition.slice(1) : condition
    if (!fieldname || typeof fieldname !== 'string') continue
    if (typeof value === 'string' && value.startsWith('eval:')) {
      try {
        value = _eval(value.slice(5), {
          doc,
          parent,
          frappe: { session: { user: getSessionUser() } },
        })
      } catch {
        continue
      }
    }
    filters[fieldname] = [operator, value]
  }
  return filters
}

/**
 * Process a raw field meta object into a UI-ready field object.
 * Returns a NEW object — never mutates the input.
 *
 * Applies in order:
 *   1. Clone raw field
 *   2. Perm level overrides (from server layout API)
 *   3. Script property overrides (from setFieldProperty)
 *   4. Select options: string → [{label, value}] array
 *   5. Link options='User' → fieldtype='User'
 *
 * @param {object} rawField - original field meta from doctypesMeta
 * @param {object} [options]
 * @param {object} [options.permOverrides] - { fieldname: { read_only: 1 } }
 * @param {object} [options.propertyOverrides] - { fieldname: { hidden: true } }
 * @returns {object} processed field (fresh object)
 */
export function processField(rawField, options = {}) {
  if (!rawField) return null

  const { permOverrides = {}, propertyOverrides = {} } = options

  // 1. Clone
  let field = { ...rawField }

  // 2. Perm level overrides (security — from server)
  const perm = permOverrides[field.fieldname]
  if (perm) {
    Object.assign(field, perm)
  }

  // 3. Script property overrides (highest priority)
  const scriptOverride = propertyOverrides[field.fieldname]
  if (scriptOverride) {
    Object.assign(field, scriptOverride)
  }

  // 4. Select options: string → array
  if (field.fieldtype === 'Select' && typeof field.options === 'string') {
    field.options = field.options.split('\n').map((option) => ({
      label: __(option),
      value: option,
    }))

    if (field.options[0]?.value !== '' && field.reqd !== 1) {
      field.options.unshift({ label: '', value: '' })
    }
  }

  // 5. Link with options='User' → fieldtype='User'
  if (field.fieldtype === 'Link' && field.options === 'User') {
    field.fieldtype = 'User'
  }

  return field
}

/**
 * Turn the Address `state` field into a country-driven Autocomplete.
 *
 * When a regional app (e.g. India Compliance) is installed, the CRM boot exposes a
 * `{ country: [states] }` map. If the address's country has a known state list, the
 * plain-text `state` field is rendered as a searchable dropdown of those states.
 * Otherwise the field is returned unchanged (free text).
 *
 * Autocomplete (not Select) is used so a legacy free-text state value that isn't in
 * the list is still preserved. Such a value is also prepended to the options, so the
 * Combobox shows its label rather than a blank (it derives the label from options).
 *
 * If a regional app is installed but no country is picked yet (so which state list
 * applies is still unknown), the field is left as free text but gets a placeholder
 * nudging the user to pick a country first.
 *
 * @param {object} field - processed field object (from processField)
 * @param {object} doc - the document data (reads `doc.country` and `doc.state`)
 * @param {string} doctype - the field's doctype; only 'Address' is enhanced
 * @param {object} [stateOptionsByCountry] - { India: ['Goa', ...] } from the boot
 * @returns {object} the field, possibly with fieldtype='Autocomplete' + options set
 */
export function applyStateFieldOptions(
  field,
  doc,
  doctype,
  stateOptionsByCountry,
) {
  if (!field || doctype !== 'Address' || field.fieldname !== 'state') {
    return field
  }

  const states = stateOptionsByCountry?.[doc?.country]
  if (!states?.length) {
    const hasRegionalStateData =
      stateOptionsByCountry && Object.keys(stateOptionsByCountry).length > 0
    if (hasRegionalStateData && !doc?.country) {
      return {
        ...field,
        placeholder: __('Select Country to see state options'),
      }
    }
    return field
  }

  // Keep an existing out-of-list value visible (the Combobox labels by matching options).
  const current = doc?.state
  const options =
    current && !states.includes(current) ? [current, ...states] : states

  return { ...field, fieldtype: 'Autocomplete', options }
}

/**
 * A Deal's contact sections, in the field kit's Link `groups` shape: the
 * organization's contacts first, every other contact below. Null without an
 * organization.
 *
 * Contact doesn't have a direct "deal" relationship - the tie is via
 * `Contact.company_name`, which is set to the Deal's organization when a
 * contact is created from a Deal (see crm_deal.py::create_contact).
 *
 * Sections rather than a filter keep contacts that aren't linked to the
 * organization yet reachable, since a Deal's contact isn't always one of them.
 */
export function dealContactGroups(organization) {
  if (!organization) return null
  return [
    {
      label: __('Contacts at {0}', [organization]),
      filters: { company_name: organization },
    },
    { label: __('Other contacts') },
  ]
}

/**
 * The sections a field's Link list splits into: a Deal's `contact` (a field of
 * the Deal, or a column of one of its tables) gets `dealContactGroups`, any
 * other field none.
 *
 * @param {object} field - field meta
 * @param {object} doc - the Deal (reads doc.organization)
 * @param {string} doctype - the Deal's doctype; only 'CRM Deal' is affected
 */
export function linkGroupsOf(field, doc, doctype) {
  if (
    doctype !== 'CRM Deal' ||
    field?.fieldname !== 'contact' ||
    field.fieldtype !== 'Link' ||
    field.options !== 'Contact'
  )
    return undefined
  return dealContactGroups(doc?.organization) ?? undefined
}

/**
 * Find mandatory fields that are missing values in the doc, and in its child
 * rows. Respects script overrides for reqd and hidden: a column's
 * (`table.column`) and a row's own (`table.column:row`) for a child field.
 *
 * @param {Array} fields - raw field meta array from doctypesMeta
 * @param {object} doc - the document data
 * @param {object} [options]
 * @param {object} [options.propertyOverrides] - { fieldname: { reqd: true, hidden: false } }
 * @param {object} [options.doctypesMeta] - for resolving parent meta in mandatory_depends_on, and the child tables' fields
 * @returns {string[]} array of missing field labels
 */
export function findMissingMandatory(fields, doc, options = {}) {
  return findMissingRequired(fields, doc, options).map(
    (missing) => missing.label,
  )
}

/**
 * The fields `findMissingMandatory` finds, each as `{ fieldname, fieldLabel, label }`;
 * a child row's also have its `table` fieldname and its `row`, and their `label`
 * says which row.
 */
export function findMissingRequired(fields, doc, options = {}) {
  if (!fields || fields.length === 0) return []
  if (!doc) return []

  const { propertyOverrides = {}, doctypesMeta = {} } = options
  const missingFields = []

  for (const df of fields) {
    const overrides = propertyOverrides[df.fieldname] || {}
    if (isHiddenField(df, overrides)) continue
    if (df.fieldtype === 'Table')
      missingFields.push(...missingInRows(df, doc, options))

    const parent = doctypesMeta[df.parent] || null
    if (
      isRequiredField(df, overrides, doc, parent) &&
      isEmptyValue(doc[df.fieldname])
    ) {
      const label = overrides.label || df.label || df.fieldname
      missingFields.push({ fieldname: df.fieldname, fieldLabel: label, label })
    }
  }

  return missingFields
}

// each row's missing fields, labelled "<field> in <table> row <n>"
function missingInRows(table, doc, options) {
  const { propertyOverrides = {}, doctypesMeta = {} } = options
  const childFields = doctypesMeta[table.options]?.fields || []
  const missing = []
  ;(doc[table.fieldname] || []).forEach((row, index) => {
    for (const df of childFields) {
      const column = `${table.fieldname}.${df.fieldname}`
      const overrides = {
        ...propertyOverrides[column],
        ...propertyOverrides[`${column}:${row.name}`],
      }
      if (isHiddenField(df, overrides)) continue
      if (!isRequiredField(df, overrides, row, doc)) continue
      if (!isEmptyValue(row[df.fieldname])) continue
      const fieldLabel = overrides.label || df.label || df.fieldname
      missing.push({
        fieldname: df.fieldname,
        fieldLabel,
        table: table.fieldname,
        row,
        label: __('{0} in {1} row {2}', [
          fieldLabel,
          table.label || table.fieldname,
          row.idx || index + 1,
        ]),
      })
    }
  })
  return missing
}

// a script's hidden wins
function isHiddenField(df, overrides) {
  return overrides.hidden !== undefined ? overrides.hidden : df.hidden
}

// a script's reqd wins, then the field's, then its mandatory_depends_on
function isRequiredField(df, overrides, doc, parent) {
  if (overrides.reqd !== undefined) return overrides.reqd
  if (df.reqd) return true
  return truthy(df.mandatory_depends_on, doc, false, parent || doc)
}

export function isEmptyValue(value) {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  )
}

/**
 * Whether a filter's field/operator pair should render a multi-select picker
 * rather than a comma-separated text input.
 *
 * `in` / `not in` match against a set, so they need a picker wherever the field
 * can offer a list: Select and Check carry their own options, Link searches its
 * target doctype. Dynamic Link is deliberately absent — its target is chosen by
 * a sibling field at runtime, so there is no doctype to search.
 */
export function isMultiValueFilter(field, operator) {
  if (!['in', 'not in'].includes(operator)) return false
  return ['Select', 'Check', 'Link'].includes(field?.fieldtype)
}

/**
 * Whether a filter field can use the `descendants of (inclusive)` operator.
 *
 * Frappe resolves it through the target's `lft` / `rgt`, so filtering a lead by
 * a parent territory also matches its child territories. It only applies to a
 * Link whose target is a tree — `get_filterable_fields` flags those with
 * `is_tree`. Frappe takes a single node here, not a list.
 */
export function supportsTreeFilter(field) {
  return field?.fieldtype === 'Link' && Boolean(field.is_tree)
}

/**
 * Coerce a stored `in` / `not in` value into the array a multi-select expects.
 *
 * A filter restored from a saved view or a URL can still hold the legacy
 * "Open,Qualified" string, and an empty selection can arrive as [''], which
 * would otherwise render as one blank checked value.
 */
export function toFilterValueArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean)
  if (!value) return []
  return String(value)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
}

/** The fields of CRM Fields Layout tabs, in order. */
export function layoutFieldsOf(tabs = []) {
  return tabs.flatMap((tab) =>
    (tab.sections || []).flatMap((section) =>
      (section.columns || []).flatMap((column) =>
        (column.fields || []).filter((field) => field?.fieldname),
      ),
    ),
  )
}

/**
 * Whether a layout section shows for `doc`: not `hidden`, and its `depends_on` holds.
 * A Sales Manager can write the condition, so it is parsed, never run.
 */
export function isSectionShown(section, doc, parent = doc) {
  return !section.hidden && truthy(section.depends_on, doc || {}, true, parent)
}

/** Whether any section of CRM Fields Layout tabs shows for `doc`: false when every one is hidden. */
export function hasShownSection(tabs = [], doc = {}) {
  return tabs.some((tab) =>
    (tab.sections || []).some((section) => isSectionShown(section, doc)),
  )
}

/**
 * The fields a create sheet checks before its insert: the ones its layout draws that a
 * person can fill. A field with a default is left out (the server fills it), and so is
 * a read-only one, one its `depends_on` hides and one in a section that does not show.
 */
export function fieldsToFill(tabs, doc) {
  const shownTabs = (tabs || []).map((tab) => ({
    ...tab,
    sections: (tab.sections || []).filter((section) =>
      isSectionShown(section, doc),
    ),
  }))
  return layoutFieldsOf(shownTabs).filter(
    (field) =>
      !field.default && !field.read_only && truthy(field.depends_on, doc, true),
  )
}

/**
 * The Select values a new record's form shows before anyone picks one: each
 * empty Select the layout draws gets its default, else its first option, as the
 * server saves it (frappe.model.create_new). Filled fields keep their value.
 */
export function getSelectDefaults(tabs, doc = {}) {
  const defaults = {}
  for (const field of layoutFieldsOf(tabs)) {
    if (field.fieldtype !== 'Select' || !isEmptyValue(doc[field.fieldname]))
      continue
    const options = Array.isArray(field.options)
      ? field.options.map((option) => option?.value ?? option)
      : String(field.options || '').split('\n')
    const value = field.default || options[0]
    if (value) defaults[field.fieldname] = value
  }
  return defaults
}
