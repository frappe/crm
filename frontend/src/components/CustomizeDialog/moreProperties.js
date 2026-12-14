// what kind of value a type holds, for the rows that fit it
const NUMBERS = ['Int', 'Float', 'Currency', 'Percent']
const DECIMALS = ['Float', 'Currency', 'Percent']
const LONG_TEXT = ['Small Text', 'Text', 'Long Text', 'Text Editor']
const ATTACHMENTS = ['Attach', 'Attach Image']
// "Site default" is no precision of the field's own
const PRECISIONS = ['', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

/**
 * The rows of a field panel's "More" group, chosen by the field's type as
 * edited: `{ key, label, kind, ... }`, where kind is text, number, switch,
 * select (with `options`) or options (a Select's choices as rows). `inverted`
 * shows a Check property the other way round (Copy value is `no_copy` off).
 * A row whose property the site's Frappe does not have is left out, as is
 * Type for a field that can be no other type and for a field made here.
 */
export function getMoreRows(field) {
  return [...getTypeRows(field), ...getCommonRows(field.fieldtype)].filter(
    (row) => row.key in field,
  )
}

function getTypeRows(field) {
  const type = field.fieldtype
  const types = field.allowed_fieldtypes ?? []
  return [
    !field.is_new &&
      types.length > 1 && {
        key: 'fieldtype',
        label: __('Type'),
        kind: 'select',
        options: types.map((value) => ({ label: __(value), value })),
      },
    type === 'Select' &&
      field.is_custom_field &&
      !field.is_new && {
        key: 'options',
        label: __('Options'),
        kind: 'options',
      },
    type === 'Select' && {
      key: 'sort_options',
      label: __('Sort options'),
      kind: 'switch',
    },
    DECIMALS.includes(type) && {
      key: 'precision',
      label: __('Precision'),
      kind: 'select',
      options: PRECISIONS.map((value) => ({
        label: value || __('Site default'),
        value,
      })),
    },
    NUMBERS.includes(type) && {
      key: 'non_negative',
      label: __('Never negative'),
      kind: 'switch',
    },
    NUMBERS.includes(type) && {
      key: 'min_value',
      label: __('Lowest value'),
      kind: 'number',
    },
    NUMBERS.includes(type) && {
      key: 'max_value',
      label: __('Highest value'),
      kind: 'number',
    },
    type === 'Data' && {
      key: 'length',
      label: __('Length'),
      kind: 'number',
      placeholder: '140',
    },
    type === 'Duration' && {
      key: 'hide_days',
      label: __('Hide days'),
      kind: 'switch',
    },
    type === 'Duration' && {
      key: 'hide_seconds',
      label: __('Hide seconds'),
      kind: 'switch',
    },
    ATTACHMENTS.includes(type) && {
      key: 'make_attachment_public',
      label: __('Public by default'),
      kind: 'switch',
    },
  ].filter(Boolean)
}

// every type's, but a check has nothing to hint at and long text cannot be unique
function getCommonRows(type) {
  return [
    type !== 'Check' && {
      key: 'placeholder',
      label: __('Placeholder'),
      kind: 'text',
      placeholder: __('None'),
    },
    {
      key: 'fetch_from',
      label: __('Fetch from'),
      kind: 'text',
      placeholder: __('Such as organization.website'),
    },
    type !== 'Check' &&
      !LONG_TEXT.includes(type) && {
        key: 'unique',
        label: __('Unique'),
        kind: 'switch',
      },
    { key: 'set_only_once', label: __('Set only once'), kind: 'switch' },
    { key: 'no_copy', label: __('Copy value'), kind: 'switch', inverted: true },
  ].filter(Boolean)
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

/** The desk's Customize Form for a doctype: every property of every field. */
export function getCustomizeFormUrl(doctype) {
  return `/app/customize-form?doc_type=${encodeURIComponent(doctype)}`
}
