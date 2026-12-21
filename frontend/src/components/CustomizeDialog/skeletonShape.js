import { getCachedResource } from 'frappe-ui'
import { isPanelPart } from './parts'

/**
 * The shape a part's skeleton draws while its layout loads: sections, each a
 * list of columns given as their row counts, such as `[[3, 2], [4]]`. It
 * copies the layout the page already drew this part from when that is in
 * memory, so nothing jumps when the editor draws; else the part's usual shape.
 */
export function getSkeletonShape(part, { isDialogRecord = false } = {}) {
  return (
    shapeOf(getPageLayout(part), isPanelPart(part)) ||
    getUsualShape(part.type, isDialogRecord)
  )
}

// the cache keys the page's own resources read each part's layout under
const PAGE_LAYOUT_KEYS = {
  Details: (part) => ['DataFields', part.doctype],
  'Side Panel': (part) => ['sidePanelSections', part.doctype],
  'Inbox Panel': (part) => ['inboxPanelSections', part.doctype],
  'Quick Entry': (part) => ['Quick Entry', part.doctype],
  'Required Fields': (part) => ['Required Fields', part.doctype],
  'Grid Row': (part) => ['Grid Row', part.doctype, part.parentDoctype],
}

function getPageLayout(part) {
  return getCachedResource(PAGE_LAYOUT_KEYS[part.type](part))?.data
}

const MAX_SECTIONS = 8
const MAX_ROWS = 12

/**
 * A page layout's shape: tabs of sections, or the side panel's sections; the
 * side panel part draws only field sections, and none of the default ones the
 * page hides until a layout is saved, so it may have no sections at all. Null
 * when the page has not loaded the layout.
 */
export function shapeOf(layout, isSidePanel = false) {
  if (!Array.isArray(layout)) return null
  const sections = layout[0]?.sections
    ? layout.flatMap((tab) => tab.sections || [])
    : layout
  const shape = sections
    .filter((section) => section.columns?.length && !section.is_default)
    .slice(0, MAX_SECTIONS)
    .map((section) =>
      (isSidePanel ? section.columns.slice(0, 1) : section.columns).map(
        (column) => Math.min((column.fields || []).length, MAX_ROWS),
      ),
    )
  return shape
}

/** A part's shape before the page has drawn it once. */
export function getUsualShape(type, isDialogRecord = false) {
  if (type === 'Side Panel' || type === 'Inbox Panel') return [[5], [4]]
  if (type === 'Required Fields') return [[2]]
  if (type === 'Grid Row') return [[3, 3]]
  if (type === 'Quick Entry')
    return isDialogRecord
      ? [[3, 3]]
      : [
          [2, 2, 2],
          [2, 2, 2],
        ]
  return [
    [3, 3, 3],
    [3, 3, 3],
  ]
}
