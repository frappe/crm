export const OVERVIEW_TAB = 'overview'

/**
 * The props of a record script's `body: { component, data, props }`:
 * its own props, then the record (`doctype`, `name`, `doc`), its `data`
 * (useRecordBodyData: `data`, `isPartial`, `failed`, `reload()`), `edit()` to
 * show the fields and `setHeader(header)` to set the header (getBodyButtons).
 * The dialog draws the body in place of its form; the full page in its
 * Overview tab. While the body is on its way (getDialogContent) the dialog
 * draws the doctype folder's RecordBodySkeleton.vue (doctypes/recordSkeletons).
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

// whether a doctype's last body had a main button: a phone sheet keeps its
// place while the next one loads, so the footer does not grow when it draws
const phoneMainShown = new Map()

/** Whether a phone sheet's skeleton keeps a place for the body's main button. */
export function expectsPhoneMain(doctype) {
  return phoneMainShown.get(doctype) ?? true
}

export function notePhoneMain(doctype, shown) {
  phoneMainShown.set(doctype, Boolean(shown))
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
