import { createResource } from 'frappe-ui'

// What the Settings tab's controls need beyond get_doctype_page: the naming
// rules and the autoname each starts with (as Frappe's DocType form sets it),
// and the records a link row picks from.

/** Each naming rule and the autoname a new pick of it starts with. */
const NAMING_RULES = {
  'Set by user': 'prompt',
  Autoincrement: 'autoincrement',
  'By fieldname': 'field:',
  'By "Naming Series" field': 'naming_series:',
  Expression: '',
  'Expression (old style)': 'format:',
  Random: 'hash',
  UUID: 'UUID',
  'By script': '',
}
// Customize Form offers fewer rules than a DocType: a standard doctype keeps its name type
const SITE_RULES = [
  'Set by user',
  'By fieldname',
  'By "Naming Series" field',
  'Expression',
  'Expression (old style)',
  'Random',
  'By script',
]
// the rules whose autoname is all there is: no pattern to type (a naming
// series' pattern is its field's options)
const FIXED_RULES = [
  'Set by user',
  'By "Naming Series" field',
  'Autoincrement',
  'Random',
  'UUID',
  'By script',
]
const PATTERN_PLACEHOLDERS = {
  Expression: 'DEAL-.#####',
  'Expression (old style)': 'format:DEAL-{#####}',
}

/** The rules the naming row offers: a custom doctype's are the DocType's, else Customize Form's; `current` stays listed. */
export function getNamingRules(standing, current) {
  const rules = standing === 'custom' ? Object.keys(NAMING_RULES) : SITE_RULES
  return current && !rules.includes(current) ? [current, ...rules] : rules
}

/** The settings a pick of naming rule `rule` sets: the rule, and its autoname to start from. */
export function getNamingChange(rule) {
  return { naming_rule: rule, autoname: NAMING_RULES[rule] ?? '' }
}

/** Whether a naming rule takes a typed pattern. */
export function hasPattern(rule) {
  return Boolean(rule) && !FIXED_RULES.includes(rule)
}

export function getPatternPlaceholder(rule) {
  return PATTERN_PLACEHOLDERS[rule] || ''
}

/** search_fields' text as fieldnames, and back. */
export function splitFields(text) {
  return (text || '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
}

export function joinFields(fieldnames) {
  return (fieldnames || []).join(',')
}

const linkOptions = new Map()

/**
 * The records a link row picks from, at most 100 by name: `target`'s, and for
 * Print Format only `doctype`'s. Cached, and asked once a row draws.
 */
export function getLinkOptions(target, doctype) {
  const key = `${target}:${doctype}`
  if (!linkOptions.has(key))
    linkOptions.set(
      key,
      createResource({
        url: 'frappe.client.get_list',
        method: 'GET',
        params: {
          doctype: target,
          fields: JSON.stringify(['name']),
          filters: JSON.stringify(
            target === 'Print Format' ? { doc_type: doctype } : {},
          ),
          order_by: 'name asc',
          limit_page_length: 100,
        },
        cache: ['doctypePageLinkOptions', target, doctype],
        transform: (rows) => rows.map((row) => row.name),
        auto: true,
      }),
    )
  return linkOptions.get(key)
}
