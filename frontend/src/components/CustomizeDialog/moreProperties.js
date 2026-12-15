// what kind of value a type holds, for the rows that fit it
const NUMBERS = ['Int', 'Float', 'Currency', 'Percent']
const DECIMALS = ['Float', 'Currency', 'Percent']
const LONG_TEXT = ['Small Text', 'Text', 'Long Text', 'Text Editor']
const ATTACHMENTS = ['Attach', 'Attach Image']
// Frappe's supports_translation: a Long Text is never translated
const TRANSLATABLE = ['Data', 'Small Text', 'Text', 'Text Editor', 'Select']
// the types Frappe's DocField offers Mask for
const MASKABLE = [
  'Data',
  'Phone',
  'Select',
  'Link',
  'Dynamic Link',
  'Read Only',
  'Password',
  'Int',
  'Float',
  'Currency',
  'Percent',
  'Duration',
  'Date',
  'Datetime',
]
// "Site default" is no precision of the field's own
const PRECISIONS = ['', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
const PERMISSION_LEVELS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

/**
 * The rows of a field panel's "More" group, chosen by the field's type as
 * edited: `{ key, label, kind, ... }`, where kind is text, number, switch,
 * select (with `options`, and `emptyValue` for the option a blank shows as),
 * options (a Select's choices as rows) or linkFilters. `inverted` shows a
 * Check property the other way round (Copy value is `no_copy` off), so a
 * label fits one line. A row whose property the site's Frappe does not have
 * is left out, as is a row whose `fits(field)` is false, such as Type for a
 * field that can be no other type and for a field made here.
 */
export function getMoreRows(field) {
  return [...getTypeRows(field), ...getCommonRows()].filter(
    ({ fits, key }) => key in field && (!fits || fits(field)),
  )
}

const isType = (types) => (field) => types.includes(field.fieldtype)
const isNotType = (types) => (field) => !types.includes(field.fieldtype)

function getTypeRows(field) {
  const types = field.allowed_fieldtypes ?? []
  return [
    {
      key: 'fieldtype',
      label: __('Type'),
      kind: 'select',
      fits: () => !field.is_new && types.length > 1,
      options: types.map((value) => ({ label: __(value), value })),
    },
    {
      key: 'options',
      label: __('Options'),
      kind: 'options',
      fits: (field) =>
        field.fieldtype === 'Select' && field.is_custom_field && !field.is_new,
    },
    ...getNumberRows(),
    ...getOtherTypeRows(),
  ]
}

function getNumberRows() {
  return [
    {
      key: 'sort_options',
      label: __('Sort options'),
      kind: 'switch',
      fits: isType(['Select']),
    },
    {
      key: 'precision',
      label: __('Precision'),
      kind: 'select',
      fits: isType(DECIMALS),
      options: PRECISIONS.map((value) => ({
        label: value || __('Site default'),
        value,
      })),
    },
    {
      key: 'non_negative',
      label: __('Never negative'),
      kind: 'switch',
      fits: isType(NUMBERS),
    },
    {
      key: 'min_value',
      label: __('Lowest value'),
      kind: 'number',
      fits: isType(NUMBERS),
    },
    {
      key: 'max_value',
      label: __('Highest value'),
      kind: 'number',
      fits: isType(NUMBERS),
    },
  ]
}

function getOtherTypeRows() {
  return [
    {
      key: 'length',
      label: __('Length'),
      kind: 'number',
      placeholder: '140',
      fits: isType(['Data']),
    },
    {
      key: 'hide_days',
      label: __('Hide days'),
      kind: 'switch',
      fits: isType(['Duration']),
    },
    {
      key: 'hide_seconds',
      label: __('Hide seconds'),
      kind: 'switch',
      fits: isType(['Duration']),
    },
    {
      key: 'make_attachment_public',
      label: __('Public by default'),
      kind: 'switch',
      fits: isType(ATTACHMENTS),
    },
    // a field made here has no record type to filter until Save
    {
      key: 'link_filters',
      label: __('Link filters'),
      kind: 'linkFilters',
      fits: (field) => field.fieldtype === 'Link' && !field.is_new,
    },
    {
      key: 'ignore_user_permissions',
      label: __('Restrict by user'),
      kind: 'switch',
      inverted: true,
      fits: isType(['Link']),
    },
    {
      key: 'translatable',
      label: __('Translatable'),
      kind: 'switch',
      fits: isType(TRANSLATABLE),
    },
    {
      key: 'ignore_xss_filter',
      label: __('Allow HTML'),
      kind: 'switch',
      fits: isType(LONG_TEXT),
    },
  ]
}

// every type's, but a check has nothing to hint at and long text cannot be unique
function getCommonRows() {
  return [
    {
      key: 'placeholder',
      label: __('Placeholder'),
      kind: 'text',
      placeholder: __('None'),
      fits: isNotType(['Check']),
    },
    {
      key: 'fetch_from',
      label: __('Fetch from'),
      kind: 'text',
      placeholder: __('Such as organization.website'),
    },
    {
      key: 'fetch_if_empty',
      label: __('Fetch if empty'),
      kind: 'switch',
      fits: (field) => Boolean(field.fetch_from),
    },
    {
      key: 'unique',
      label: __('Unique'),
      kind: 'switch',
      fits: isNotType(['Check', ...LONG_TEXT]),
    },
    { key: 'set_only_once', label: __('Set only once'), kind: 'switch' },
    { key: 'no_copy', label: __('Copy value'), kind: 'switch', inverted: true },
    {
      key: 'ignore_versioning',
      label: __('Track changes'),
      kind: 'switch',
      inverted: true,
    },
    {
      key: 'in_import_template',
      label: __('Import template'),
      kind: 'switch',
    },
    {
      key: 'permlevel',
      label: __('Permission level'),
      kind: 'select',
      emptyValue: '0',
      options: PERMISSION_LEVELS.map((value) => ({ label: value, value })),
    },
    {
      key: 'mask',
      label: __('Mask value'),
      kind: 'switch',
      fits: isType(MASKABLE),
    },
  ]
}

/** A Select's options text as rows; a blank first line (a new record starts empty) is kept aside. */
export function getOptionRows(options) {
  return (options || '').split('\n').filter((option) => option.trim())
}

/** Rows back to options text, keeping a blank first line the field had. */
export function getOptionsText(rows, options) {
  const startsEmpty = (options || '').startsWith('\n') || !options
  return [...(startsEmpty ? [''] : []), ...rows].join('\n')
}
