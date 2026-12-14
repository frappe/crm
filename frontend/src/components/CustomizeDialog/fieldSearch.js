import { COMMON_TYPES, typeName } from './fieldTypes'

/**
 * A part's fields to add (useLayoutEditor's `fieldsToAdd`) whose label or
 * fieldname has `query`, as rows `{ name, label, type, is_custom_field }`:
 * the right panel's list and the Add field picker show the same ones.
 */
export function searchFieldsToAdd(fields, query) {
  const text = query.trim().toLowerCase()
  return fields
    .filter(
      (field) =>
        !text ||
        (field.label || '').toLowerCase().includes(text) ||
        field.fieldname.includes(text),
    )
    .map((field) => ({
      name: field.fieldname,
      label: field.label || field.fieldname,
      type: typeName(field),
      is_custom_field: Boolean(field.is_custom_field),
    }))
}

/** The types a new field can have (`newFieldTypes`) for `query`: the common ones before typing, every match after. */
export function searchFieldTypes(types, query) {
  const text = query.trim().toLowerCase()
  return text
    ? types.filter((type) => __(type).toLowerCase().includes(text))
    : COMMON_TYPES.filter((type) => types.includes(type))
}
