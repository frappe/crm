/*
 * The web form's fields as crm_form_fields.html draws each fieldtype: a text
 * box, a long text box, a select (Select and Link) or a checkbox.
 */
export function getFormFields(form) {
  const given = form.fields?.length
    ? form.fields
    : DEFAULT_FORM_FIELDS.map((label) => __(label))
  return given.map((entry, index) => {
    const field = typeof entry === 'string' ? { label: entry } : entry
    return {
      key: `${index}-${field.label}`,
      label: field.label || __('Untitled'),
      kind: getFieldKind(field.fieldtype),
      required: Boolean(field.reqd ?? field.required),
    }
  })
}

const DEFAULT_FORM_FIELDS = ['First Name', 'Last Name', 'Email', 'Organization']
const LONG_TYPES = [
  'Small Text',
  'Text',
  'Long Text',
  'Text Editor',
  'HTML Editor',
  'Markdown Editor',
]

function getFieldKind(fieldtype) {
  if (LONG_TYPES.includes(fieldtype)) return 'long'
  if (['Select', 'Link'].includes(fieldtype)) return 'select'
  return fieldtype === 'Check' ? 'check' : 'text'
}
