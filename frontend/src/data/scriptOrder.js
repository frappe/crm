/** Sorts CRM Form Script rows as they run: a later row wins, a higher priority, then a newer row. */
export function byLayerOrder(a, b) {
  return (
    (a?.priority || 0) - (b?.priority || 0) ||
    String(a?.creation || '').localeCompare(String(b?.creation || ''))
  )
}
