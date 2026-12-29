import { toRaw } from 'vue'

// the forms drawing each record, by the record's document
const landings = new WeakMap()

/** A form drawing `document` lands on its fields with `land(fieldname)`; returns the unregister. */
export function registerLanding(document, land) {
  const key = toRaw(document)
  if (!landings.has(key)) landings.set(key, new Set())
  landings.get(key).add(land)
  return () => landings.get(key)?.delete(land)
}

/** Lands on the field in the first form of `document` that draws it; false when none does. */
export async function landOn(document, fieldname) {
  for (const land of landings.get(toRaw(document)) || []) {
    if (await land(fieldname)) return true
  }
  return false
}
