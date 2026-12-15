/** The record the Customize dialog was opened on, `{ doc, titles }`: its fields show this record's values. */
export const CUSTOMIZE_RECORD = Symbol('customizeRecord')

/** Opens the record page's Customize dialog, `(part, selection, table)`, with its part in the page's URL hash; a page without one provides nothing. */
export const OPEN_CUSTOMIZE_DIALOG = Symbol('openCustomizeDialog')

/** New section and New field as plain actions (useEditorMenus' createActions): what draws a trigger for them injects this. */
export const CREATE_ACTIONS = Symbol('customizeCreateActions')

/** How property rows draw inside the All properties dialog, `{ lane }`: the label lane's width class, and a lane for the changed dot. */
export const PROPERTY_ROWS = Symbol('customizePropertyRows')
