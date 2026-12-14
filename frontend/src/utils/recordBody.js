export const OVERVIEW_TAB = 'overview'

/**
 * The props of a record script's `body: { component, data, props }`:
 * its own props, then the record (`doctype`, `name`, `doc`), its `data`
 * (useRecordBodyData: `data`, `isPartial`, `failed`, `reload()`), `edit()` to
 * show the fields and `setHeader(header)` to set the header (getBodyButtons).
 * The dialog draws the body in place of its form; the full page in its
 * Overview tab. While the body is on its way (getDialogContent) the dialog
 * draws the doctype folder's RecordBodySkeleton.vue (pageFiles/recordSkeletons),
 * shaped by the record or the list row it was opened from.
 */
export function getRecordBodyProps(
  body,
  { doctype, name, doc, edit, setHeader, data },
) {
  return {
    ...body?.props,
    doctype,
    name,
    doc,
    data: data?.data.value ?? null,
    isPartial: Boolean(data?.isPartial.value),
    failed: Boolean(data?.failed.value),
    reload: data?.reload || (() => {}),
    edit: edit || (() => {}),
    setHeader: setHeader || (() => {}),
  }
}

/**
 * Where a body's header actions draw, in a dialog and on the full page. `header` is setHeader's `{ title,
 * subtitle, primary, buttons, menu }`: one main button (`solid` for a filled
 * one), the buttons beside it, and ⋯ items after Edit, each `{ label, icon,
 * onClick }`.
 *
 * On a computer the buttons, then the main button, sit left of ⋯. On a phone
 * the main button (else the first button) is the footer's full-width button,
 * and the other buttons go to ⋯ after the body's items.
 */
export function getBodyButtons(header = {}, isPhone = false) {
  const { primary = null, buttons = [], menu = [] } = header
  if (!isPhone) {
    return {
      header: [...buttons, primary].filter(Boolean),
      phoneMain: null,
      menu,
    }
  }
  const phoneMain = primary || buttons[0] || null
  return {
    header: [],
    phoneMain,
    menu: [...menu, ...buttons.filter((button) => button !== phoneMain)],
  }
}

/**
 * A body's header with the record's header items its record.js places:
 * `places` is `body.header`, `{ primary, buttons, menu }`, each a list of
 * header item names. `items` are the record's merged header items
 * (getHeaderItems), so a site script's label, icon, hidden and order apply.
 * The first shown `primary` item is the main button, solid when the item has
 * `primary: true`. The ⋯ items wait for the body's data (`hasData`), as a
 * note made from the call links to the call's lead.
 */
export function placeHeaderItems(
  header,
  items,
  places,
  { hasData = true } = {},
) {
  if (!places) return header
  const take = (names = []) =>
    items
      .filter((item) => names.includes(item?.name) && !item.component)
      .map(toBodyButton)
  const { primary = null, buttons = [], menu = [] } = header
  return {
    ...header,
    primary: primary || take(places.primary)[0] || null,
    buttons: [...buttons, ...take(places.buttons)],
    menu: [...menu, ...(hasData ? take(places.menu) : [])],
  }
}

/** Header items less those a body places (placeHeaderItems): they draw only beside the body. */
export function withoutPlacedItems(items, places) {
  if (!places) return items
  const names = new Set(Object.values(places).flat())
  return items.filter((item) => !names.has(item?.name))
}

function toBodyButton(item) {
  return {
    name: item.name,
    label: item.label,
    icon: item.icon,
    solid: Boolean(item.primary),
    onClick: item.onClick,
  }
}

/**
 * What a record dialog draws: 'form' (a new record, Edit, or a doctype with no
 * body), 'body', or 'skeleton' while a body is still on its way. `fileBody` is
 * getRecordFileBody's answer (undefined while record.js loads), `body` the one
 * the record's scripts set. A body never draws after the form: the dialog waits
 * on the skeleton until the scripts ran, and shows the form only if they set none.
 */
export function getDialogContent({
  isSaved,
  editing,
  fileBody,
  body,
  scriptsLoaded,
}) {
  if (!isSaved || editing) return 'form'
  if (body?.component) return 'body'
  if (fileBody === null || (fileBody && scriptsLoaded)) return 'form'
  return 'skeleton'
}

/**
 * The full record page's Overview tab, first, for a record script's `body`;
 * null without one. Its content is the body itself (RecordPage keeps the body
 * mounted on every tab, so the header it sets stays).
 */
export function getOverviewTab(body, component) {
  if (!body?.component) return null
  return {
    value: OVERVIEW_TAB,
    label: 'Overview',
    iconLeft: 'lucide-layout-dashboard',
    component,
  }
}
