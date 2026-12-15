import { getDetailsLayout } from '@/components/SidePanel/useDetailsTab'
import { isFieldFinderOpen } from '@/composables/fieldFinder'
import { landOn } from '@/fieldKit/landing'
import { shallowRef, watch } from 'vue'
import { getFinderGroups } from './finderItems'

// how long a pick waits for its field to draw (a tab's form, a panel's sections)
const LAND_WAIT_MS = 3000
// how long a lazy control (a text editor) may take to draw over its placeholder
const CONTROL_WAIT_MS = 1000
const RING_MS = 1500
// what a drawn control holds: a placeholder holds none of these
const CONTROL = '[contenteditable], input, textarea, select, button'
// where the cursor goes in a field, first found first: an editor (before its
// toolbar's buttons), an input, or the value a click edits
const CURSOR_TARGETS = [
  '[contenteditable="true"]',
  'input, textarea, select',
  '[tabindex="0"], button',
]

/**
 * A record page's field finder (FieldFinder): `getGroups` lists the fields the
 * page shows (getFinderGroups); `pick` shows one: the side panel opens
 * (`expandPanel()`) or Details does (`openDetails()`), the field's section
 * opens, the field scrolls to the middle, rings for a moment and takes the
 * cursor unless it is read-only. `record` is the page's document.
 */
export function useRecordFieldFinder({
  doctype,
  record,
  getPanelSections,
  hasDetails,
  openDetails,
  expandPanel,
}) {
  // the Details layout, the cached resource the tab reads, taken once the finder opens
  const detailsLayout = shallowRef(null)
  watch(
    isFieldFinderOpen,
    (isOpen) => {
      if (isOpen && !detailsLayout.value)
        detailsLayout.value = getDetailsLayout(doctype, { reuse: true })
    },
    { immediate: true },
  )

  function getGroups(query) {
    return getFinderGroups(query, {
      panelSections: getPanelSections(),
      detailsTabs: hasDetails() ? detailsLayout.value?.data : null,
      doc: record.doc || {},
      overrides: record.fieldPropertyOverrides || {},
      lockedFields: record.lockedFields,
    })
  }

  let picks = 0
  async function pick(item) {
    const pickNumber = ++picks
    const isCurrent = () => pickNumber === picks
    if (item.place === 'panel') await expandPanel()
    else openDetails()
    const landed = await waitFor(
      () => landOn(record, item.fieldname, getLandingOptions(item)),
      LAND_WAIT_MS,
      isCurrent,
    )
    if (!landed) return
    const cell = findCell(item)
    // a read-only field draws no control to wait for
    if (item.takesCursor)
      await waitFor(
        () => cell?.querySelector(CONTROL),
        CONTROL_WAIT_MS,
        isCurrent,
      )
    if (!isCurrent()) return
    ring(findControlBox(cell))
    // a lazy editor can drop the landing's cursor while it starts
    if (item.takesCursor)
      await waitFor(() => hasCursor(cell), CONTROL_WAIT_MS, isCurrent)
  }

  return { getGroups, pick }
}

function getLandingOptions(item) {
  return {
    place: item.place === 'panel' ? 'panel' : 'form',
    cursor: item.takesCursor,
  }
}

// true once `check()` is, polled until `ms` pass or `isCurrent()` turns false
async function waitFor(check, ms, isCurrent) {
  const until = Date.now() + ms
  while (isCurrent() && Date.now() < until) {
    if (await check()) return true
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return false
}

function hasCursor(cell) {
  if (cell.contains(document.activeElement)) return true
  const selector = CURSOR_TARGETS.find((each) => cell.querySelector(each))
  if (selector) cell.querySelector(selector).focus()
  return false
}

function findCell({ place, fieldname }) {
  const name = CSS.escape(fieldname)
  return document.querySelector(
    place === 'panel'
      ? `[data-panel-field="${name}"]`
      : `[data-record-scroll] .field[data-fieldname="${name}"]`,
  )
}

// the box the field's control draws: the first rounded one after its label,
// as an input, a select, an editor or a table; a side panel row's value box
function findControlBox(cell) {
  if (!cell?.isConnected) return null
  const label = cell.querySelector('[data-slot="label"]')
  const isAfterLabel = (element) =>
    !label ||
    (!label.contains(element) &&
      label.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
  const isRounded = (element) =>
    parseFloat(getComputedStyle(element).borderTopLeftRadius) > 0
  return (
    [...cell.querySelectorAll('*')].find(
      (element) => isAfterLabel(element) && isRounded(element),
    ) || cell
  )
}

let unring = () => {}
// Espresso's focus ring for a moment, on the control the page already draws
function ring(element) {
  unring()
  if (!element) return
  element.classList.add('focus-ring')
  const timer = setTimeout(
    () => element.classList.remove('focus-ring'),
    RING_MS,
  )
  unring = () => {
    clearTimeout(timer)
    element.classList.remove('focus-ring')
  }
}
