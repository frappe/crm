import { layoutFieldsOf } from '@/utils/fieldTransforms'

/**
 * A form's layout `tabs` with its "Choose existing" Link fields
 * (`existing`, `{ fieldname: section }`, see normalizeExisting). A picked
 * field shows where the layout has it, in its own section (Deal's
 * organization_section, which the layout keeps hidden); its section, if it
 * names one, hides. A picked field the layout lacks takes its section's
 * place, keeping its label, or with no section shows in a section of its
 * own at the top. A Link field that is not picked does not show. `meta` is
 * the form doctype's meta, which gives each Link field.
 */
export function getExistingTabs(tabs, existing, picked, meta) {
  const names = Object.keys(existing)
  if (!names.length || !tabs?.length) return tabs
  const swapped = names.filter((name) => existing[name])
  const inLayout = new Set(layoutFieldsOf(tabs).map((field) => field.fieldname))
  const linkField = (name) => getLinkField(name, meta)
  const isShown = (link) =>
    picked[link] && (!existing[link] || inLayout.has(link))
  const withSwaps = tabs.map((tab) => ({
    ...tab,
    sections: (tab.sections || []).map((section) => {
      const name = swapped.find((link) => isSection(section, existing[link]))
      if (name && picked[name] && inLayout.has(name))
        return { ...section, hidden: true }
      if (name && picked[name])
        return {
          ...section,
          hidden: false,
          columns: [{ name: `${name}_existing`, fields: [linkField(name)] }],
        }
      return hideLinks(section, names, isShown)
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

// a section's existing Link fields show only when `isShown` says so, as a
// required Link; a layout may keep the section of a shown one hidden (Deal's
// contact_section)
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
      fields: (column.fields || []).map((field) => {
        if (!names.includes(field?.fieldname)) return field
        if (!isShown(field.fieldname)) return { ...field, hidden: 1 }
        return { ...field, reqd: 1, hidden: 0 }
      }),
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
