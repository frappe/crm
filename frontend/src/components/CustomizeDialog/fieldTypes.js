// desk v2's field type icons (frontend/src/pages/doctypeEditor/fieldtypes.ts)
const ICONS = {
  Data: 'lucide-type',
  Email: 'lucide-mail',
  'Small Text': 'lucide-text',
  Text: 'lucide-text',
  'Long Text': 'lucide-text',
  'Text Editor': 'lucide-pilcrow',
  'Markdown Editor': 'lucide-pilcrow',
  'HTML Editor': 'lucide-file-code',
  Code: 'lucide-code',
  Password: 'lucide-key-round',
  Phone: 'lucide-phone',
  Int: 'lucide-hash',
  Float: 'lucide-hash',
  Currency: 'lucide-banknote',
  Percent: 'lucide-percent',
  Rating: 'lucide-star',
  Duration: 'lucide-timer',
  Check: 'lucide-square-check',
  Select: 'lucide-list',
  Autocomplete: 'lucide-list',
  Color: 'lucide-palette',
  Date: 'lucide-calendar',
  Datetime: 'lucide-calendar-clock',
  Time: 'lucide-clock',
  Link: 'lucide-link',
  'Dynamic Link': 'lucide-link-2',
  Table: 'lucide-table',
  'Table MultiSelect': 'lucide-tags',
  Attach: 'lucide-paperclip',
  'Attach Image': 'lucide-image-up',
  Image: 'lucide-image',
  'Attachment Gallery': 'lucide-images',
  Signature: 'lucide-pen-line',
  Geolocation: 'lucide-map-pin',
  JSON: 'lucide-braces',
  'Read Only': 'lucide-lock',
  HTML: 'lucide-code-xml',
  Heading: 'lucide-heading',
  Button: 'lucide-square-mouse-pointer',
  Barcode: 'lucide-barcode',
  Icon: 'lucide-smile',
}

/** The New field group's types; the other creatable types come through its search. */
export const COMMON_TYPES = [
  'Data',
  'Select',
  'Link',
  'Date',
  'Datetime',
  'Check',
  'Currency',
  'Int',
  'Float',
  'Text',
  'Phone',
  'Email',
]

/**
 * Every type a new field can have, as the API takes them
 * (crm/form_layout/fields.py), plus Email. A part offers the ones the kit
 * draws (editorFieldTypes), so Signature, Barcode and Attachment Gallery show
 * once the kit has their controls.
 */
export const NEW_FIELD_TYPES = [
  ...COMMON_TYPES,
  'Small Text',
  'Long Text',
  'Text Editor',
  'Percent',
  'Rating',
  'Duration',
  'Time',
  'Color',
  'Autocomplete',
  'Attach',
  'Attach Image',
  'Code',
  'JSON',
  'HTML Editor',
  'Markdown Editor',
  'Password',
  'Geolocation',
  'Icon',
  'Table',
  'Table MultiSelect',
  'Dynamic Link',
  'Image',
  'HTML',
  'Read Only',
  'Heading',
  'Button',
  'Attachment Gallery',
  'Signature',
  'Barcode',
]

export const typeIcon = (name) => ICONS[name] ?? 'lucide-type'

/** The name a field's type shows by: "Email" for Data with the `Email` option. */
export const typeName = (field) =>
  field.fieldtype === 'Data' && field.options === 'Email'
    ? 'Email'
    : field.fieldtype

/** A type's name back to the field's type and options. */
export const typeOf = (name) =>
  name === 'Email'
    ? { fieldtype: 'Data', options: 'Email' }
    : { fieldtype: name, options: '' }
