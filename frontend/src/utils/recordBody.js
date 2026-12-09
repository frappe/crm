/**
 * The props of a record script's `body: { component, props }`: its own props,
 * then the record (`doctype`, `name`, `doc`), `edit()` to show the fields and
 * `setHeader(header)` to set the dialog's header (getBodyButtons). The dialog
 * draws the body in place of its form; the full page above its fields.
 */
export function getRecordBodyProps(
  body,
  { doctype, name, doc, edit, setHeader },
) {
  return {
    ...body?.props,
    doctype,
    name,
    doc,
    edit: edit || (() => {}),
    setHeader: setHeader || (() => {}),
  }
}

/**
 * Where a body's header actions draw. `header` is setHeader's `{ title,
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
