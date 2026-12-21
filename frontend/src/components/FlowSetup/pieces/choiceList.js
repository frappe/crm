/*
 * A one-line list's draft (deal stages, lead statuses, sources, lost reasons):
 * rows as chips { id, name, label }. `name` is the saved record a chip keeps
 * (renamed to `label`); a new chip has none. Saved rows are { name, ... }.
 */

let lastId = 0
export function newChip(label = '', name = null) {
  return { id: ++lastId, name, label }
}

export function getSavedChips(saved) {
  return saved.map((row) => newChip(row.name, row.name))
}

/*
 * Labels Flow drafted or the user typed: a label named like a saved row keeps it.
 * A label `shown` already has keeps that row (its id and record), so a fill moves
 * only the rows it changes.
 */
export function getChipsFromLabels(labels, saved, shown = []) {
  const cleaned = labels
    .map((label) => String(label ?? '').trim())
    .filter(Boolean)
  const unused = [...shown]
  const kept = cleaned.map((label) => {
    const at = unused.findIndex(
      (chip) => chip.label.trim().toLowerCase() === label.toLowerCase(),
    )
    return at < 0 ? null : unused.splice(at, 1)[0]
  })
  const taken = new Set(kept.map((chip) => chip?.name?.toLowerCase()))
  const free = new Map(
    saved
      .filter((row) => !taken.has(row.name.toLowerCase()))
      .map((row) => [row.name.toLowerCase(), row]),
  )
  return cleaned.map((label, index) => {
    if (kept[index]) return { ...kept[index], label }
    const row = free.get(label.toLowerCase())
    free.delete(label.toLowerCase())
    return newChip(label, row?.name ?? null)
  })
}

/* A new chip named like a saved row no other chip keeps takes it back, as the server does. */
export function resolve(chips, saved) {
  const kept = new Set(chips.map((chip) => chip.name).filter(Boolean))
  const free = new Map(
    saved
      .filter((row) => !kept.has(row.name))
      .map((row) => [row.name.toLowerCase(), row.name]),
  )
  return chips.map((chip) => {
    if (chip.name) return chip
    const name = free.get(chip.label.trim().toLowerCase())
    free.delete(chip.label.trim().toLowerCase())
    return name ? { ...chip, name } : chip
  })
}

/*
 * Saved rows no chip keeps, and where their records go: [{ name, to, count }].
 * A row's records (`count(row)`) move to the nearest kept row before it, else
 * to the new first row, so a record never moves forward.
 */
export function getRecordMoves(draft, saved, count) {
  const chips = resolve(draft, saved)
  const kept = new Set(chips.map((chip) => chip.name).filter(Boolean))
  const labelOf = (name) => chips.find((chip) => chip.name === name)?.label
  const first = chips.find((chip) => chip.label.trim())
  const firstKept = chips.find((chip) => chip.name)
  // a new first row named like a row that stays falls back to the first kept row
  const taken = new Set(
    saved
      .filter((row) => kept.has(row.name))
      .map((row) => row.name.toLowerCase()),
  )
  const start =
    first?.name || !taken.has(first?.label.trim().toLowerCase())
      ? first?.label
      : firstKept?.label
  return saved
    .map((row, index) => {
      if (kept.has(row.name) || !count(row)) return null
      const before = saved
        .slice(0, index)
        .findLast((entry) => kept.has(entry.name))
      const to = before ? labelOf(before.name) : start
      return { name: row.name, to, count: count(row) }
    })
    .filter((move) => move?.to)
}

/* Each chip's colour by id: its saved row's, else the next `palette` colour no saved row keeps. */
export function getChipColors(draft, saved, palette) {
  const chips = resolve(draft, saved)
  const savedOf = new Map(saved.map((row) => [row.name, row]))
  const used = new Set(
    chips.map((chip) => savedOf.get(chip.name)?.color).filter(Boolean),
  )
  const free = palette.filter((color) => !used.has(color))
  let next = 0
  return new Map(
    chips.map((chip) => [
      chip.id,
      savedOf.get(chip.name)?.color ?? free[next++ % free.length] ?? palette[0],
    ]),
  )
}

/* The chips with the one at `from` moved to `to`; null when it can't move there. */
export function getMovedChips(chips, from, to) {
  if (to < 0 || to >= chips.length || from === to) return null
  const list = [...chips]
  list.splice(to, 0, list.splice(from, 1)[0])
  return list
}

/* What the save APIs take: [{ label, name? }], empty rows left out. */
export function getRowsToSave(chips) {
  return chips
    .filter((chip) => chip.label.trim())
    .map((chip) => ({
      label: chip.label.trim(),
      ...(chip.name ? { name: chip.name } : {}),
    }))
}

/* True when the chips say the same as `other`: same rows, same names, same order. */
export function isSameDraft(chips, other) {
  const key = (list) =>
    JSON.stringify(list.map((chip) => [chip.name, chip.label.trim()]))
  return key(chips) === key(other)
}
