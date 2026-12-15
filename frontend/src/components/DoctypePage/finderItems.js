import {
  SETTINGS_SECTIONS,
  findSection,
  getSectionGroups,
} from './settingsCatalogue'

// What the DocType page's finder (Ctrl+J) finds: the doctype's fields and its
// tables' row fields, and the Settings rows. Each group shows its first
// matches only, so the list stays short while you type.

const SHOWN = 5
// fields that only lay the form out: nothing to select on the canvas
const BREAKS = ['Section Break', 'Column Break', 'Tab Break']

/**
 * The finder's matches for `query`, `{ fields, settings }`. `doctypes` is
 * `[{ meta, partKey, place }]`: the doctype's meta (no part: the field's part
 * is found when picked) and each table row part's, with what the row reads
 * at the right ("Products rows"). `kind` is get_doctype_page's.
 */
export function findItems(query, { doctypes, kind }) {
  const text = query.trim().toLowerCase()
  const matches = (label) => label.toLowerCase().includes(text)
  const fields = doctypes
    .flatMap(({ meta, partKey, place }) =>
      (meta?.fields || [])
        .filter((field) => !BREAKS.includes(field.fieldtype) && field.label)
        .map((field) => ({
          key: `${partKey || ''}:${field.fieldname}`,
          label: __(field.label),
          fieldname: field.fieldname,
          partKey,
          suffix: place || __(field.fieldtype),
        })),
    )
    .filter((field) => matches(field.label))
  const settings = SETTINGS_SECTIONS.flatMap((section) =>
    getSectionGroups(section.key, kind).flatMap((group) =>
      group.rows.map((row) => ({
        key: row.key,
        label: __(row.label),
        section: section.key,
        suffix: __(findSection(section.key).label),
      })),
    ),
  ).filter((setting) => matches(setting.label))
  return { fields: fields.slice(0, SHOWN), settings: settings.slice(0, SHOWN) }
}

/** The part a picked field opens in: the open part if it places it, else the first opened part that does, else `fallbackKey`. */
export function findFieldPart(fieldname, editors, openKey, fallbackKey) {
  const places = (editor) =>
    editor.state.sections.some((section) =>
      section.columns.some((column) => column.fields.includes(fieldname)),
    )
  const open = editors.find((editor) => editor.part.key === openKey)
  if (open && places(open)) return openKey
  return editors.find(places)?.part.key || fallbackKey
}
