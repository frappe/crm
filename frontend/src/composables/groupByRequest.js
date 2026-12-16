// A Group by field the list view's header menu asked for, for the Group by view
// it opens: that view takes it once, as it seeds.
const requests = new Map()

/** Ask the doctype's Group by view, once it opens, to group by `fieldname`. */
export function requestGroupBy(doctype, fieldname) {
  requests.set(doctype, fieldname)
}

/** The field asked for, or null; the request is used up. */
export function takeGroupByRequest(doctype) {
  const fieldname = requests.get(doctype) ?? null
  requests.delete(doctype)
  return fieldname
}
