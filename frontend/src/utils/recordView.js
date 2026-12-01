// Where the reader left each record this session: its tab and how far each
// tab was scrolled. In memory only: a reload starts fresh, and the URL hash
// belongs to #settings.

const MAX_RECORDS = 50
const views = new Map()

/** `{ tab, scroll }` for a record; `tab` is null until one was picked. */
export function getRecordView(doctype, name) {
  return views.get(getKey(doctype, name)) || { tab: null, scroll: {} }
}

export function rememberTab(doctype, name, tab) {
  const view = getRecordView(doctype, name)
  save(doctype, name, { ...view, tab })
}

export function rememberScroll(doctype, name, tab, top) {
  const view = getRecordView(doctype, name)
  save(doctype, name, { ...view, scroll: { ...view.scroll, [tab]: top } })
}

export function forgetRecordViews() {
  views.clear()
}

// the latest record goes last, so the oldest is first out
function save(doctype, name, view) {
  const key = getKey(doctype, name)
  views.delete(key)
  views.set(key, view)
  if (views.size > MAX_RECORDS) views.delete(views.keys().next().value)
}

function getKey(doctype, name) {
  return `${doctype}\u0000${name}`
}
