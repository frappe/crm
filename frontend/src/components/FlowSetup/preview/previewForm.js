import { getFieldKind } from '../../FormEditor/formModel'

/*
 * The web form as crm_form.html draws it: sections of columns of fields, each
 * field a text box, a long text box, a select (Select and Link) or a checkbox.
 * A form with no `sections` (older callers, the default) is one section of its flat `fields`.
 */
export function getFormSections(form) {
  if (!form.sections?.length) {
    return [{ key: 's0', label: '', columns: [getFormFields(form)] }]
  }
  return form.sections
    .map((section, sectionIndex) => ({
      key: `s${sectionIndex}`,
      label: section.label || '',
      columns: section.columns.map((column, columnIndex) =>
        column.map((field, index) =>
          toField(field, `${sectionIndex}-${columnIndex}-${index}`),
        ),
      ),
    }))
    .filter((section) => section.label || section.columns.some((c) => c.length))
}

export function getFormFields(form) {
  const given = form.fields?.length
    ? form.fields
    : DEFAULT_FORM_FIELDS.map((label) => __(label))
  return given.map((entry, index) =>
    toField(typeof entry === 'string' ? { label: entry } : entry, index),
  )
}

const DEFAULT_FORM_FIELDS = ['First Name', 'Last Name', 'Email', 'Organization']

function toField(field, index) {
  return {
    key: `${index}-${field.label}`,
    label: field.label || __('Untitled'),
    kind: getFieldKind(field.fieldtype),
    required: Boolean(field.reqd ?? field.required),
  }
}
