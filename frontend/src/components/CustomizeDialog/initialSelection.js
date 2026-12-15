/**
 * What the Customize dialog selects on open, from a right-click's `{ fieldname }`
 * or `{ section }` (a section's name): the field when the part has it, else
 * the section when the part has it, else nothing. `selector` finds it drawn.
 */
export function getInitialSelection(state, { fieldname, section } = {}) {
  if (fieldname && state.fields[fieldname]) {
    return {
      fieldname,
      selector: `[data-field][data-fieldname="${CSS.escape(fieldname)}"]`,
    }
  }
  const shown = section && state.sections.find((s) => s.name === section)
  if (!shown) return null
  return {
    section: shown,
    selector: `[data-section-name="${CSS.escape(section)}"]`,
  }
}
