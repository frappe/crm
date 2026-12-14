import { findField, moveFieldToSection, newSection } from './layoutMoves'

/**
 * Moves on a form part's tabs, as the Customize dialog makes them. A tab is
 * `{ name, label }`; a section names its tab by `tab` (see layoutMoves.js).
 * The sections stay one list: a tab's sections are those that name it, in the
 * list's order. A rename changes a tab's label only, so page scripts that
 * name the tab keep working. Each function changes the lists in place.
 */

export function sectionsOf(sections, tabName) {
  return sections.filter((section) => section.tab === tabName)
}

/** The name the page shows for a tab, translated: an unnamed one reads Details. */
export function tabLabel(tab) {
  return __(tab.label || 'Details')
}

/** Whether the page draws a tab row: for two or more tabs, or one with a label. */
export function hasTabRow(tabs) {
  return tabs.length > 1 || Boolean(tabs[0]?.label)
}

/**
 * Adds a tab after `afterIndex` (last without one), holding one empty section
 * made of `section` ({ label, columns }); returns it. The first tab of a part
 * with no tab row is named Details, kept untranslated as the page keeps it.
 */
export function addTab(tabs, sections, afterIndex, { label, section }) {
  if (tabs.length && !hasTabRow(tabs)) tabs[0].label = 'Details'
  const tab = { name: uniqueName(tabs), label }
  tabs.splice((afterIndex ?? tabs.length - 1) + 1, 0, tab)
  sections.push(newSection({ ...section, tab: tab.name }))
  return tab
}

/** Moves a tab `by` places; returns where it is. */
export function moveTab(tabs, index, by) {
  const to = index + by
  if (to < 0 || to >= tabs.length) return index
  tabs.splice(to, 0, tabs.splice(index, 1)[0])
  return to
}

/** Puts the tabs in the order of `names`, as a drag leaves them. */
export function orderTabs(tabs, names) {
  const ordered = names.map((name) => tabs.find((tab) => tab.name === name))
  tabs.splice(0, tabs.length, ...ordered)
}

/**
 * Removes a tab and its sections; returns their fieldnames, which go back to
 * Fields to add. The last tab stays. With one tab left it loses its name, so
 * the page draws no tab row again.
 */
export function removeTab(tabs, sections, name) {
  const index = tabs.findIndex((tab) => tab.name === name)
  if (index === -1 || tabs.length < 2) return []
  tabs.splice(index, 1)
  const gone = sectionsOf(sections, name)
  sections.splice(0, sections.length, ...sections.filter((s) => s.tab !== name))
  if (tabs.length === 1) tabs[0].label = ''
  return gone.flatMap((section) =>
    section.columns.flatMap((column) => column.fields),
  )
}

/** Moves a section to the end of another tab. */
export function moveSectionToTab(sections, section, tabName) {
  if (section.tab === tabName) return
  sections.splice(sections.indexOf(section), 1)
  section.tab = tabName
  sections.push(section)
}

/** Moves a section `by` places among its tab's sections; returns whether it moved. */
export function moveSectionInTab(sections, section, by) {
  const siblings = sectionsOf(sections, section.tab)
  const neighbour = siblings[siblings.indexOf(section) + by]
  if (!neighbour) return false
  const from = sections.indexOf(section)
  const to = sections.indexOf(neighbour)
  sections[from] = neighbour
  sections[to] = section
  return true
}

/**
 * Moves a field to the end of another tab: into its last section, as Move to
 * section places it, or into a new section made of `section` ({ label,
 * columns }) when the tab has none.
 */
export function moveFieldToTab(sections, fieldname, tabName, section) {
  const place = findField(sections, fieldname)
  if (!place || sections[place.sectionIndex].tab === tabName) return
  if (!sectionsOf(sections, tabName).length)
    sections.push(newSection({ ...section, tab: tabName }))
  const last = sectionsOf(sections, tabName).at(-1)
  moveFieldToSection(sections, fieldname, sections.indexOf(last))
}

function uniqueName(tabs) {
  let name
  do name = `tab_${Math.random().toString(36).slice(2, 6)}`
  while (tabs.some((tab) => tab.name === name))
  return name
}
