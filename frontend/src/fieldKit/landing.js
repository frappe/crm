import { toRaw } from 'vue'

// the surfaces drawing each record, by the record's document: its forms
// (`form`), and on a record page its side panel (`panel`)
const landings = new WeakMap()

/**
 * A surface drawing `document` lands on its fields with `land(fieldname, { cursor })`;
 * returns the unregister. `place` is what it is: `form` or `panel`.
 */
export function registerLanding(document, land, place = 'form') {
  const key = toRaw(document)
  if (!landings.has(key)) landings.set(key, new Set())
  const entry = { land, place }
  landings.get(key).add(entry)
  return () => landings.get(key)?.delete(entry)
}

/**
 * Lands on the field in the first surface of `document` in `place` that draws
 * it; false when none does. `cursor: false` shows the field with no cursor in it.
 */
export async function landOn(
  document,
  fieldname,
  { place = 'form', cursor = true } = {},
) {
  for (const entry of landings.get(toRaw(document)) || []) {
    if (entry.place !== place) continue
    if (await entry.land(fieldname, { cursor })) return true
  }
  return false
}
