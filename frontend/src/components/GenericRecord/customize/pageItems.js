/**
 * The Customize page's items, `{ name, label, isShown, reason, canHide }`,
 * from the record page's full tab and side panel lists (those it does not
 * show too). `reason` says when an item that shows only sometimes shows.
 */

// built-in tabs that show only sometimes, and when (getRecordTabs)
const TAB_REASONS = {
  emails: () => __('When the record takes email'),
  comments: () => __('Phone only'),
  calls: () => __('When it has any'),
  tasks: () => __('When it has any'),
  notes: () => __('When it has any'),
  connections: () =>
    __(
      "Shows when the side panel's Connections section is hidden, and on a phone",
    ),
}

/**
 * The tabs in page order. Only a tab a page script may name can be hidden:
 * a built-in one (`builtinNames`) or one a script adds (`scriptNames`).
 */
export function getTabItems(tabs, { builtinNames = [], scriptNames = [] }) {
  const named = new Set([...builtinNames, ...scriptNames])
  return tabs.map((tab) => ({
    name: tab.value,
    label: __(tab.label || tab.name),
    isShown: tab.isShown !== false,
    reason:
      tab.isShown === false
        ? TAB_REASONS[tab.value]?.() || __('Not shown on this record')
        : '',
    canHide: named.has(tab.value),
  }))
}

/** The side panel sections in page order; a field section counts its fields. */
export function getSectionItems(sections, { noun }) {
  return sections.map((section) => ({
    name: section.name,
    label: getSectionLabel(section),
    isShown: section.isShown !== false,
    reason: getSectionReason(section, noun),
    canHide: true,
  }))
}

function getSectionLabel(section) {
  if (section.name === 'sla') return __('SLA')
  if (section.name === 'connections') return __('Connections')
  const label = [section.label, section.title].find(
    (text) => typeof text === 'string' && text,
  )
  return __(label || section.name)
}

function getSectionReason(section, noun) {
  if (section.name === 'sla') return __('When the {0} has one', [noun])
  if (section.name === 'connections') return __('When it has any')
  const fields = (section.columns || []).flatMap((column) => column.fields)
  if (fields.length === 1) return __('1 field')
  if (fields.length) return __('{0} fields', [fields.length])
  return section.isShown === false ? __('Not shown on this record') : ''
}

/** What a hidden item's row in the "+ Add" menu says about it, if anything. */
export function getHiddenNote(listName, name) {
  if (listName === 'panelSections' && name === 'connections')
    return __('While hidden, the record shows a Connections tab instead')
  return ''
}
