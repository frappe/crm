import { getGroups } from './settingsCatalogue'

// What the DocType page's finder (Ctrl+J) finds: the doctype's fields and its
// tables' row fields, and the Settings rows by their label or desk's name. Each group shows its first
// matches only, so the list stays short while you type.

const SHOWN = 5
// fields that only lay the form out: nothing to select on the canvas
const BREAKS = ['Section Break', 'Column Break', 'Tab Break']

/**
 * The finder's matches for `query`, `{ fields, settings }`. `doctypes` is
 * `[{ meta, partKey, place }]`: the doctype's meta (no part: the field's part
 * is found when picked) and each table row part's, with what the row reads
 * at the right ("Products rows"). `kind` is get_doctype_page's; in Design
 * (`design`, with the page's settings `keys`) the Design rows and the row
 * lists (Connections…) are found too.
 */
export function findItems(query, { doctypes, kind, design = false, keys }) {
  const text = query.trim().toLowerCase()
  const matches = (label) => label.toLowerCase().includes(text)
  const fields = doctypes
    .flatMap(({ meta, partKey, place }) =>
      (meta?.fields || [])
        // Design leaves out the fields this site added
        .filter(
          (field) =>
            !BREAKS.includes(field.fieldtype) &&
            field.label &&
            !(design && field.is_custom_field),
        )
        .map((field) => ({
          key: `${partKey || ''}:${field.fieldname}`,
          label: __(field.label),
          fieldname: field.fieldname,
          partKey,
          suffix: place || __(field.fieldtype),
        })),
    )
    .filter((field) => matches(field.label))
  const settings = getGroups(kind, { design, keys })
    .flatMap((group) =>
      (group.list ? [group] : group.rows).map((row) => ({
        key: row.key,
        label: __(row.label),
        desk: __(row.desk),
        suffix: __(group.list ? 'Rows' : group.label),
      })),
    )
    .filter((setting) => matches(setting.label) || matches(setting.desk))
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
