/**
 * A field type's own setting: the row the field panel shows right under
 * Label, such as a Table's "Rows of". `getTypeSettings(field, fields)` gives
 * `[{ id, key, label, kind, need, hint, value, toValue, ... }]`: `key` is the
 * property the row writes (`options` for most), `value` what the control
 * shows and `toValue(shown)` the property's new value. `need` is `must`
 * (Frappe refuses the field without it) or `asks` (Frappe takes it empty, but
 * the field then shows nothing); `hint` says what to choose. Kinds: table
 * (`hasLinkField` for a Table MultiSelect), field (`fieldtypes` and
 * `linksTo`), area, options, select (`options`, `emptyValue`), filters (on
 * `doctype`) and text. A new Select's and a new Link's rows are
 * FieldProperties' own.
 */

// Frappe's data_field_options
const DATA_FORMATS = ['Email', 'Phone', 'URL', 'Name', 'Barcode', 'IBAN']
// the names desk's code control knows, one per language
const CODE_LANGUAGES = [
  'Python',
  'JS',
  'HTML',
  'CSS',
  'Markdown',
  'SCSS',
  'JSON',
  'Go',
  'Jinja',
  'SQL',
]
const STARS = ['3', '4', '5', '6', '7', '8', '9', '10']
// ButtonControl's getButtonTheme; blank is Default
const BUTTON_COLORS = ['Primary', 'Info', 'Success', 'Warning', 'Danger']
// JsBarcode's formats; EAN is EAN-8 or EAN-13 by the value's length
const BARCODE_FORMATS = [
  'CODE128',
  'EAN',
  'EAN13',
  'EAN8',
  'UPC',
  'CODE39',
  'ITF14',
  'codabar',
]
// Customize Form sets a standard field's options only on these
const OPTIONS_CHANGE_TYPES = ['Read Only', 'HTML', 'Data']

const choices = (values, emptyLabel) => [
  ...(emptyLabel ? [{ label: emptyLabel, value: '' }] : []),
  ...values.map((value) => ({ label: __(value), value })),
]
const asText = (shown) => shown || ''

const SETTINGS = {
  Table: () => [tableRow(false)],
  'Table MultiSelect': () => [tableRow(true)],
  'Dynamic Link': () => [
    {
      // "Record type from" takes two lines in the label lane
      label: __('Record type'),
      tooltip: __('The field that holds the record type'),
      kind: 'field',
      need: 'must',
      hint: __('Choose a record type field'),
      placeholder: __('Choose a field'),
      error: __('Choose the field that holds the record type.'),
      fieldtypes: ['Link', 'Select'],
      linksTo: 'DocType',
    },
  ],
  Image: () => [
    {
      label: __('Shows file from'),
      kind: 'field',
      need: 'asks',
      hint: __('Choose a file field'),
      placeholder: __('Choose a field'),
      error: __('Choose the Attach or Attach Image field it shows.'),
      fieldtypes: ['Attach', 'Attach Image'],
    },
  ],
  HTML: () => [
    {
      label: __('Content'),
      kind: 'area',
      need: 'asks',
      hint: __('Add its content'),
      error: __('Add the HTML it shows.'),
      placeholder: __('Such as <p>Discounts above 20% need approval.</p>'),
    },
  ],
  Autocomplete: () => [{ label: __('Options'), kind: 'options' }],
  Data: () => [
    {
      label: __('Format'),
      kind: 'select',
      options: choices(DATA_FORMATS, __('Plain text')),
    },
  ],
  Code: () => [
    {
      label: __('Language'),
      kind: 'select',
      options: choices(CODE_LANGUAGES, __('Plain text')),
    },
  ],
  Currency: () => [
    {
      label: __('Currency from'),
      kind: 'field',
      fieldtypes: ['Link'],
      linksTo: 'Currency',
      placeholder: __('Site currency'),
    },
  ],
  Rating: () => [
    {
      label: __('Stars'),
      kind: 'select',
      emptyValue: '5',
      options: choices(STARS),
    },
  ],
  'Attachment Gallery': () => [
    {
      key: 'link_filters',
      label: __('Files shown'),
      kind: 'filters',
      doctype: 'File',
    },
  ],
  'Read Only': () => [
    {
      key: 'fetch_from',
      label: __('Fetch from'),
      kind: 'text',
      placeholder: __('Such as organization.website'),
    },
  ],
  Button: () => [
    {
      key: 'button_color',
      label: __('Color'),
      kind: 'select',
      tooltip: __('Its click comes from a page script'),
      options: choices(BUTTON_COLORS, __('Default')),
    },
  ],
  Barcode: () => [
    barcodeRow('format', {
      label: __('Format'),
      kind: 'select',
      options: choices(BARCODE_FORMATS, __('Default')),
    }),
    barcodeRow('valueField', {
      label: __('Copy value to'),
      kind: 'field',
      tooltip: __('A Data field that gets the barcode’s value'),
      fieldtypes: ['Data'],
      placeholder: __('None'),
    }),
  ],
}

function tableRow(hasLinkField) {
  return {
    label: __('Rows of'),
    kind: 'table',
    need: 'must',
    hint: __('Choose a table'),
    error: __('Choose the table whose rows this field holds.'),
    hasLinkField,
  }
}

// desk keeps a Barcode's settings as JSON in its options
function barcodeRow(name, row) {
  return {
    ...row,
    id: name,
    value: (field) => readJson(field.options)[name] || '',
    toValue: (shown, field) => {
      const settings = { ...readJson(field.options), [name]: shown }
      if (!shown) delete settings[name]
      return Object.keys(settings).length ? JSON.stringify(settings) : ''
    },
  }
}

function readJson(text) {
  try {
    const value = JSON.parse(text || '{}')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

/** The type's setting rows for `field`, as the panel shows them right under Label. */
export function getTypeSettings(field) {
  return (SETTINGS[field.fieldtype]?.() ?? []).map((row) => {
    const key = row.key ?? 'options'
    return {
      id: row.id ?? key,
      key,
      ...row,
      value: row.value ? row.value(field) : field[key] ?? '',
      toValue: row.toValue ?? asText,
      isLocked: isLocked(field, key),
    }
  })
}

// a standard field's options are the DocType's, but for the types Customize Form lets change
function isLocked(field, key) {
  return (
    key === 'options' &&
    !field.is_custom_field &&
    !OPTIONS_CHANGE_TYPES.includes(field.fieldtype)
  )
}

/**
 * What a field still needs before Save can make it, as the editing area says
 * it ("Choose a table"), or '' when nothing. A new field needs its `must` and
 * `asks` settings, a new Select an option and a new Link a record type; a
 * saved field only its `must` ones.
 */
export function getMissingSetting(field) {
  if (field.is_new && field.fieldtype === 'Select')
    return field.optionRows.some((o) => o.trim()) ? '' : __('Add an option')
  if (field.is_new && field.fieldtype === 'Link')
    return field.linksTo ? '' : __('Choose a record type')
  const needed = getTypeSettings(field).find(
    (row) =>
      (row.need === 'must' || (row.need === 'asks' && field.is_new)) &&
      !String(row.value).trim(),
  )
  return needed?.hint ?? ''
}

/** What the setting row says once Save stopped at the field. */
export function getMissingError(field) {
  if (field.is_new && field.fieldtype === 'Select')
    return __('Add the options people choose from.')
  if (field.is_new && field.fieldtype === 'Link')
    return __('Choose the record type it links to.')
  return getTypeSettings(field).find((row) => row.need)?.error ?? ''
}

/** `fields` (by fieldname) a field row can choose: saved ones of `fieldtypes`, by label. */
export function getFieldChoices(fields, { fieldtypes, linksTo }) {
  return Object.values(fields)
    .filter(
      (field) =>
        !field.is_new &&
        fieldtypes.includes(field.fieldtype) &&
        (!linksTo || field.fieldtype !== 'Link' || field.options === linksTo),
    )
    .map((field) => ({
      label: field.label || field.fieldname,
      value: field.fieldname,
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
}
