/**
 * Whether the site made `field`, so its options and its life are the site's:
 * a Custom Field, or any field of a doctype made on this site (the API lets
 * only those of a doctype's own fields be deleted).
 */
export function isSiteField(field) {
  return Boolean(field.is_custom_field || field.can_delete)
}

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
// Frappe's in_global_search types
const SEARCHABLE = [
  'Data',
  'Select',
  'Table',
  'Text',
  'Text Editor',
  'Link',
  'Small Text',
  'Long Text',
  'Read Only',
  'Heading',
  'Dynamic Link',
]
// fields that show no value of their own: no list column or quick filter
const DISPLAY_ONLY = [
  'Button',
  'HTML',
  'Heading',
  'Image',
  'Fold',
  'Table',
  'Table MultiSelect',
]
// Frappe's check_unique_and_text
const UNIQUE_TYPES = ['Data', 'Link', 'Read Only', 'Int']
// Frappe's check_precision takes 1 to 6; "Site default" is no precision of the field's own
const PRECISIONS = ['', '1', '2', '3', '4', '5', '6']
const PERMISSION_LEVELS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

/**
 * The rows the "All properties" dialog adds to the panel's own, chosen by
 * the field's type as edited and by the part: `{ key, group, label, kind,
 * tooltip, ... }`, where `group` is the dialog's heading (propertyGroups.js)
 * and kind is
 * text, number, switch, select (with `options`, and `emptyValue` for the
 * option a blank shows as), options (a Select's choices as rows) or
 * linkFilters. `inverted` shows a Check property the other way round (Copy
 * value is `no_copy` off), so a label fits one line; `tooltip` says where in
 * CRM the property acts. A row whose property the site's Frappe does not have
 * is left out, as is a row whose `fits(field, part)` is false, such as Type
 * for a field made here. `part` is `{ isRow, isSubmittable, fieldtypes }`:
 * the fields are a table's row, the record can be submitted, and the types
 * the kit draws in this part (Type offers only those).
 */
export function getMoreRows(field, part = {}) {
  return [
    ...getTypeRows(field, part),
    ...getCommonRows(),
    ...getPlaceRows(part),
  ].filter(({ fits, key }) => key in field && (!fits || fits(field, part)))
}

const isType = (types) => (field) => types.includes(field.fieldtype)
const isNotType = (types) => (field) => !types.includes(field.fieldtype)

// a type the kit does not draw (part.fieldtypes) is no choice yet
function getTypeRows(field, { fieldtypes } = {}) {
  const types = (field.allowed_fieldtypes ?? []).filter(
    (type) =>
      !fieldtypes || type === field.fieldtype || fieldtypes.includes(type),
  )
  return [
    {
      key: 'fieldtype',
      group: 'general',
      label: __('Type'),
      kind: 'select',
      fits: () => !field.is_new && types.length > 1,
      options: types.map((value) => ({ label: __(value), value })),
    },
    {
      key: 'options',
      group: 'general',
      label: __('Options'),
      kind: 'options',
      fits: (field) =>
        field.fieldtype === 'Select' && isSiteField(field) && !field.is_new,
    },
    ...getNumberRows(),
    ...getOtherTypeRows(),
  ]
}

function getNumberRows() {
  return [
    {
      key: 'sort_options',
      group: 'value',
      label: __('Sort options'),
      kind: 'switch',
      fits: isType(['Select']),
    },
    {
      key: 'precision',
      group: 'value',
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
      group: 'value',
      label: __('Never negative'),
      kind: 'switch',
      fits: isType(NUMBERS),
    },
    {
      key: 'min_value',
      group: 'value',
      label: __('Lowest value'),
      kind: 'number',
      fits: isType(NUMBERS),
    },
    {
      key: 'max_value',
      group: 'value',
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
      group: 'value',
      label: __('Length'),
      kind: 'number',
      placeholder: '140',
      fits: isType(['Data']),
    },
    {
      key: 'hide_days',
      group: 'value',
      label: __('Hide days'),
      kind: 'switch',
      fits: isType(['Duration']),
    },
    {
      key: 'hide_seconds',
      group: 'value',
      label: __('Hide seconds'),
      kind: 'switch',
      fits: isType(['Duration']),
    },
    {
      key: 'make_attachment_public',
      group: 'value',
      label: __('Public by default'),
      kind: 'switch',
      fits: isType(ATTACHMENTS),
    },
    // a field made here has no record type to filter until Save
    {
      key: 'link_filters',
      group: 'value',
      label: __('Link filters'),
      kind: 'linkFilters',
      fits: (field) => field.fieldtype === 'Link' && !field.is_new,
    },
    {
      key: 'ignore_user_permissions',
      group: 'permissions',
      label: __('Restrict by user'),
      kind: 'switch',
      tooltip: __('Lists only the records the user’s permissions allow'),
      inverted: true,
      fits: isType(['Link']),
    },
    {
      key: 'translatable',
      group: 'value',
      label: __('Translatable'),
      kind: 'switch',
      fits: isType(TRANSLATABLE),
    },
    {
      key: 'ignore_xss_filter',
      group: 'value',
      label: __('Allow HTML'),
      kind: 'switch',
      fits: isType(LONG_TEXT),
    },
  ]
}

// every type's, but a check has nothing to hint at and only some types can be unique
function getCommonRows() {
  return [
    {
      key: 'placeholder',
      group: 'general',
      label: __('Placeholder'),
      kind: 'text',
      placeholder: __('None'),
      fits: isNotType(['Check']),
    },
    // a Read Only's is its type setting, under Label
    {
      key: 'fetch_from',
      group: 'value',
      label: __('Fetch from'),
      kind: 'text',
      placeholder: __('Such as organization.website'),
      fits: isNotType(['Read Only']),
    },
    {
      key: 'fetch_if_empty',
      group: 'value',
      label: __('Fetch if empty'),
      kind: 'switch',
      tooltip: __('Fetches only while the field is empty'),
      fits: (field) => Boolean(field.fetch_from),
    },
    {
      key: 'unique',
      group: 'value',
      label: __('Unique'),
      kind: 'switch',
      fits: isType(UNIQUE_TYPES),
    },
    {
      key: 'set_only_once',
      group: 'value',
      label: __('Set only once'),
      kind: 'switch',
    },
    {
      key: 'no_copy',
      group: 'value',
      label: __('Copy value'),
      kind: 'switch',
      inverted: true,
    },
    {
      key: 'ignore_versioning',
      group: 'value',
      label: __('Track changes'),
      kind: 'switch',
      tooltip: __('Changes show in the record’s activity'),
      inverted: true,
    },
    {
      key: 'permlevel',
      group: 'permissions',
      label: __('Permission level'),
      kind: 'select',
      tooltip: __('Roles see and change it by their permissions at this level'),
      emptyValue: '0',
      options: PERMISSION_LEVELS.map((value) => ({ label: value, value })),
    },
    {
      key: 'mask',
      group: 'permissions',
      label: __('Mask value'),
      kind: 'switch',
      tooltip: __('Shown masked, such as XXXX, to roles that may not see it'),
      fits: isType(MASKABLE),
    },
  ]
}

// where the field shows in CRM: lists, search, quick entry, a submitted record, print
function getPlaceRows(part) {
  return [
    {
      key: 'in_list_view',
      group: 'lists',
      label: part.isRow ? __('Table column') : __('List column'),
      kind: 'switch',
      tooltip: part.isRow
        ? __('A default column of this table')
        : __('A default list column, until a view is saved'),
      fits: (field, { isRow }) =>
        isRow || !DISPLAY_ONLY.includes(field.fieldtype),
    },
    {
      key: 'in_standard_filter',
      group: 'lists',
      label: __('Quick filter'),
      kind: 'switch',
      tooltip: __('A default quick filter of the list'),
      fits: (field, { isRow }) =>
        !isRow && !DISPLAY_ONLY.includes(field.fieldtype),
    },
    {
      key: 'in_global_search',
      group: 'lists',
      label: __('In search'),
      kind: 'switch',
      tooltip: __('Search finds records by it'),
      fits: (field, { isRow }) =>
        !isRow && SEARCHABLE.includes(field.fieldtype),
    },
    {
      key: 'allow_in_quick_entry',
      group: 'lists',
      label: __('In quick entry'),
      kind: 'switch',
      tooltip: __('The quick entry form, until its layout is saved'),
      fits: (field, { isRow }) =>
        !isRow && !['Table', 'Table MultiSelect'].includes(field.fieldtype),
    },
    {
      key: 'in_import_template',
      group: 'lists',
      label: __('Import template'),
      kind: 'switch',
      tooltip: __('A column of the data import template'),
    },
    {
      key: 'allow_on_submit',
      group: 'value',
      label: __('Edit after submit'),
      kind: 'switch',
      tooltip: __('Stays editable on a submitted record'),
      fits: (field, { isSubmittable }) => Boolean(isSubmittable),
    },
    ...getPrintRows(),
  ]
}

function getPrintRows() {
  return [
    {
      key: 'print_hide',
      group: 'print',
      label: __('Hide in print'),
      kind: 'switch',
      tooltip: __('Left out of print'),
    },
    {
      key: 'print_hide_if_no_value',
      group: 'print',
      label: __('Hide if empty'),
      kind: 'switch',
      tooltip: __('Print: left out when empty'),
      fits: (field) => !field.print_hide && NUMBERS.includes(field.fieldtype),
    },
    {
      key: 'print_width',
      group: 'print',
      label: __('Print width'),
      kind: 'text',
      placeholder: __('Such as 100px'),
      tooltip: __('Print: the column’s width in this table'),
      fits: (field, { isRow }) => Boolean(isRow),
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
