import { layoutFieldsOf } from '@/utils/fieldTransforms'

/**
 * A form's layout `tabs` with its "Choose existing" Link fields
 * (`existing`, `{ fieldname: section }`, see normalizeExisting): a picked
 * field with a section takes that section's place, keeping its label; a
 * picked field with none shows where the layout has it, else in a section of
 * its own at the top. A Link field that is not picked does not show.
 * `meta` is the form doctype's meta, which gives each Link field.
 */
export function getExistingTabs(tabs, existing, picked, meta) {
  const names = Object.keys(existing)
  if (!names.length || !tabs?.length) return tabs
  const swapped = names.filter((name) => existing[name])
  const inLayout = new Set(layoutFieldsOf(tabs).map((field) => field.fieldname))
  const linkField = (name) => getLinkField(name, meta)
  const withSwaps = tabs.map((tab) => ({
    ...tab,
    sections: (tab.sections || []).map((section) => {
      const name = swapped.find((link) => isSection(section, existing[link]))
      if (name && picked[name])
        return {
          ...section,
          hidden: false,
          columns: [{ name: `${name}_existing`, fields: [linkField(name)] }],
        }
      return hideLinks(
        section,
        names,
        (link) => picked[link] && !existing[link],
      )
    }),
  }))
  const loose = names.filter(
    (name) => !existing[name] && picked[name] && !inLayout.has(name),
  )
  if (!loose.length) return withSwaps
  const [first, ...rest] = withSwaps
  const section = {
    name: 'existing_links',
    label: '',
    hideLabel: true,
    columns: [{ name: 'existing_links_column', fields: loose.map(linkField) }],
  }
  return [{ ...first, sections: [section, ...first.sections] }, ...rest]
}

/** Each layout section's fieldnames, by its name and by its label. */
export function getSectionFields(tabs) {
  const fields = {}
  for (const tab of tabs || []) {
    for (const section of tab.sections || []) {
      const names = (section.columns || []).flatMap((column) =>
        (column.fields || []).map((field) => field?.fieldname).filter(Boolean),
      )
      for (const key of [section.name, section.label].filter(Boolean))
        fields[key] = names
    }
  }
  return fields
}

function isSection(section, name) {
  return Boolean(name) && (section.name === name || section.label === name)
}

// a section's existing Link fields show only when `isShown` says so; a
// layout may keep the section of a shown one hidden (Deal's contact_section)
function hideLinks(section, names, isShown) {
  const fieldnames = (section.columns || []).flatMap((column) =>
    (column.fields || []).map((field) => field?.fieldname),
  )
  const showsLink = names.some(
    (name) => fieldnames.includes(name) && isShown(name),
  )
  return {
    ...section,
    ...(showsLink ? { hidden: false } : {}),
    columns: (section.columns || []).map((column) => ({
      ...column,
      fields: (column.fields || []).map((field) =>
        names.includes(field?.fieldname) && !isShown(field.fieldname)
          ? { ...field, hidden: 1 }
          : field,
      ),
    })),
  }
}

// a picked Link field must be filled
function getLinkField(fieldname, meta) {
  const field = meta?.fields?.find((f) => f.fieldname === fieldname)
  return {
    fieldname,
    fieldtype: 'Link',
    label: fieldname,
    ...field,
    reqd: 1,
    hidden: 0,
  }
}
