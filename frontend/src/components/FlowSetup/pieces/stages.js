/*
 * The deal stages piece's draft: the open stages as chips { id, name, label }.
 * `name` is the CRM Deal Status a chip keeps (renamed to `label`); a new chip
 * has none. Won and Lost end every pipeline and are not chips.
 */

// the deal status types that end a pipeline: every pipeline ends in Won and Lost
const CLOSED_TYPES = ['Won', 'Lost']
// a label Flow or the user gives for a closing stage: Won and Lost already end the pipeline
const CLOSING = /^(closed?[\s/&-]*)?(won|lost)$/i

// a new stage takes the first color no open stage has, as save_deal_stages does
export const STAGE_COLORS = [
  'gray',
  'orange',
  'blue',
  'yellow',
  'purple',
  'cyan',
  'teal',
  'violet',
  'pink',
  'amber',
]

let lastId = 0
export function newChip(label = '', name = null) {
  return { id: ++lastId, name, label }
}

/* The statuses saved now, from get_setup_status: { open, closed }. */
export function getSavedStages(status) {
  const stages = status?.deal_stages ?? []
  return {
    open: stages.filter((stage) => !CLOSED_TYPES.includes(stage.type)),
    closed: stages.filter((stage) => CLOSED_TYPES.includes(stage.type)),
  }
}

export function getSavedChips(open) {
  return open.map((stage) => newChip(stage.name, stage.name))
}

/*
 * Labels Flow drafted or the user typed: a label named like a saved stage keeps it.
 * A label `shown` already has keeps that row (its id and stage), so a fill moves
 * only the rows it changes.
 */
export function getChipsFromLabels(labels, open, shown = []) {
  const cleaned = labels
    .map((label) => String(label ?? '').trim())
    .filter((label) => label && !CLOSING.test(label))
  const unused = [...shown]
  const kept = cleaned.map((label) => {
    const at = unused.findIndex(
      (chip) => chip.label.trim().toLowerCase() === label.toLowerCase(),
    )
    return at < 0 ? null : unused.splice(at, 1)[0]
  })
  const taken = new Set(kept.map((chip) => chip?.name?.toLowerCase()))
  const free = new Map(
    open
      .filter((stage) => !taken.has(stage.name.toLowerCase()))
      .map((stage) => [stage.name.toLowerCase(), stage]),
  )
  return cleaned.map((label, index) => {
    if (kept[index]) return { ...kept[index], label }
    const stage = free.get(label.toLowerCase())
    free.delete(label.toLowerCase())
    return newChip(label, stage?.name ?? null)
  })
}

/* A new chip named like a saved stage no other chip keeps takes it back, as the server does. */
function resolve(chips, open) {
  const kept = new Set(chips.map((chip) => chip.name).filter(Boolean))
  const free = new Map(
    open
      .filter((stage) => !kept.has(stage.name))
      .map((stage) => [stage.name.toLowerCase(), stage.name]),
  )
  return chips.map((chip) => {
    if (chip.name) return chip
    const name = free.get(chip.label.trim().toLowerCase())
    free.delete(chip.label.trim().toLowerCase())
    return name ? { ...chip, name } : chip
  })
}

/* Saved stages that no chip keeps, and where their deals go: [{ status, to, deals }]. */
export function getMoves(draft, open) {
  const chips = resolve(draft, open)
  const kept = new Set(chips.map((chip) => chip.name).filter(Boolean))
  const labelOf = (name) => chips.find((chip) => chip.name === name)?.label
  const first = chips.find((chip) => chip.label.trim())
  const firstKept = chips.find((chip) => chip.name)
  // a new first stage named like a status that stays falls back to the first kept stage
  const taken = new Set(
    open
      .filter((stage) => kept.has(stage.name))
      .map((stage) => stage.name.toLowerCase()),
  )
  const start =
    first?.name || !taken.has(first?.label.trim().toLowerCase())
      ? first?.label
      : firstKept?.label
  return open
    .map((stage, index) => {
      if (kept.has(stage.name) || !stage.deals) return null
      const before = open
        .slice(0, index)
        .findLast((entry) => kept.has(entry.name))
      const to = before ? labelOf(before.name) : start
      return { status: stage.name, to, deals: stage.deals }
    })
    .filter((move) => move?.to)
}

/* Each chip's Kanban colour by id: its saved stage's, else the next colour no saved stage keeps. */
export function getChipColors(draft, open) {
  const chips = resolve(draft, open)
  const savedOf = new Map(open.map((stage) => [stage.name, stage]))
  const used = new Set(
    chips.map((chip) => savedOf.get(chip.name)?.color).filter(Boolean),
  )
  const free = STAGE_COLORS.filter((color) => !used.has(color))
  let next = 0
  return new Map(
    chips.map((chip) => [
      chip.id,
      savedOf.get(chip.name)?.color ??
        free[next++ % free.length] ??
        STAGE_COLORS[0],
    ]),
  )
}

/* The board the live preview draws: [{ key, label, color, deals, closed }]. */
export function getBoard(draft, { open, closed }) {
  const chips = resolve(draft, open)
  const savedOf = new Map(open.map((stage) => [stage.name, stage]))
  const colors = getChipColors(draft, open)
  const moved = getMoves(draft, open)
  const stages = chips
    .filter((chip) => chip.label.trim())
    .map((chip) => {
      const deals =
        (savedOf.get(chip.name)?.deals ?? 0) +
        moved
          .filter((move) => move.to === chip.label)
          .reduce((sum, move) => sum + move.deals, 0)
      return {
        key: chip.id,
        label: chip.label.trim(),
        color: colors.get(chip.id),
        deals,
      }
    })
  const ends = closed.map((stage) => ({
    key: stage.name,
    label: stage.name,
    color: stage.color,
    deals: stage.deals,
    closed: true,
  }))
  return [...stages, ...ends]
}

/* The chips with the one at `from` moved to `to`; null when it can't move there. */
export function getMovedChips(chips, from, to) {
  if (to < 0 || to >= chips.length || from === to) return null
  const list = [...chips]
  list.splice(to, 0, list.splice(from, 1)[0])
  return list
}

/* What save_deal_stages takes. */
export function getStagesToSave(chips) {
  return chips
    .filter((chip) => chip.label.trim())
    .map((chip) => ({
      label: chip.label.trim(),
      ...(chip.name ? { name: chip.name } : {}),
    }))
}

/* True when the chips say the same as `other`: same stages, same names, same order. */
export function isSameDraft(chips, other) {
  const key = (list) =>
    JSON.stringify(list.map((chip) => [chip.name, chip.label.trim()]))
  return key(chips) === key(other)
}

export function getMoveLine({ status, to, deals }) {
  return deals === 1
    ? __('1 deal in {0} moves to {1}', [status, to])
    : __('{0} deals in {1} move to {2}', [deals.toLocaleString(), status, to])
}
