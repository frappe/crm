/**
 * The props of a record script's `body: { component, props }`: its own props,
 * then the record (`doctype`, `name`, `doc`), `edit()` to show the fields and
 * `setHeader({ primary })` to give the header one main action. The dialog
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
