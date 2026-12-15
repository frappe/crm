import { shownField } from '@/fieldKit/shownField'
import { isFetchedFromLink } from '@/utils/fetchFrom'
import { isSectionShown } from '@/utils/fieldTransforms'

// What a record page's field finder (⌘J) finds: the fields the page shows now,
// the side panel's, then the Details tab's. Each group shows its first matches
// only, so the list stays short while you type.

const SHOWN = 5
// fields that only lay the form out
const BREAKS = ['Section Break', 'Column Break', 'Tab Break']
// fields with no one control to type in: a pick shows them only
const NO_CURSOR = ['Table', 'HTML']

/**
 * The finder's groups for `query`: `[{ name, label, items }]`, Side panel then
 * Details. Each item is `{ key, label, suffix, fieldname, place, takesCursor }`,
 * `place` being `panel` or `details`, `suffix` its section's label and
 * `takesCursor` false for a read-only field or a table. A field in both
 * places is one row, under Side panel. `panelSections` are the side panel's
 * sections as the page draws them; `detailsTabs` the Details tab's layout, or
 * null when the page has no Details tab. `doc`, `overrides` (a script's field
 * and section properties) and `lockedFields` decide what shows.
 */
export function getFinderGroups(query, sources) {
  const text = query.trim().toLowerCase()
  const matches = (item) => item.label.toLowerCase().includes(text)
  const panel = getPanelItems(sources)
  const inPanel = new Set(panel.map((item) => item.fieldname))
  const details = getDetailsItems(sources).filter(
    (item) => !inPanel.has(item.fieldname),
  )
  return [
    { name: 'panel', label: __('Side panel'), items: panel },
    { name: 'details', label: __('Details'), items: details },
  ].map((group) => ({
    ...group,
    items: group.items.filter(matches).slice(0, SHOWN),
  }))
}

/** The side panel's shown fields, as SidePanelLayout decides them. */
export function getPanelItems({ panelSections = [], ...context }) {
  return panelSections
    .filter((section) => !section.component && section.columns?.length)
    .filter((section) => isShown(section, context))
    .flatMap((section) =>
      toItems(section.columns[0].fields, section.label, 'panel', context),
    )
}

/** The Details tab's shown fields, as its form decides them; none without the tab. */
export function getDetailsItems({ detailsTabs, ...context }) {
  const tabs = (detailsTabs || []).filter(
    (tab) => !context.overrides?.[tab.name]?.hidden,
  )
  return tabs.flatMap((tab) =>
    (tab.sections || [])
      .filter((section) => isShown(section, context))
      .flatMap((section) =>
        toItems(
          (section.columns || []).flatMap((column) => column.fields || []),
          getPlace(section, tab, tabs.length),
          'details',
          context,
        ),
      ),
  )
}

// the label the form shows over the field: its section's, else its tab's
// when the form has a tab strip
function getPlace(section, tab, tabCount) {
  if (section.label && !section.hideLabel) return section.label
  return tabCount > 1 ? tab.label : ''
}

// a script's `hidden` wins over the section's own `depends_on`
function isShown(section, { doc = {}, overrides = {} }) {
  const hidden = overrides[section.name]?.hidden
  if (hidden !== undefined) return !hidden
  return isSectionShown(section, doc)
}

function toItems(fields, sectionLabel, place, context) {
  const { doc = {}, overrides = {}, lockedFields } = context
  return fields
    .filter((field) => field?.fieldname && field.label)
    .filter((field) => !BREAKS.includes(field.fieldtype))
    .map((field) => shownField(field, { doc, overrides, lockedFields }))
    .filter((field) => field.visible)
    .map((field) => ({
      key: `${place}:${field.fieldname}`,
      label: __(field.label),
      suffix: sectionLabel ? __(sectionLabel) : '',
      fieldname: field.fieldname,
      place,
      takesCursor: !(
        field.read_only ||
        isFetchedFromLink(field, doc) ||
        NO_CURSOR.includes(field.fieldtype)
      ),
    }))
}
