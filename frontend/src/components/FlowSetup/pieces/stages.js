/*
 * The deal stages piece's draft: the open stages as choiceList chips. Won and
 * Lost end every pipeline and are not chips.
 */
import {
  getChipColors,
  getChipsFromLabels,
  getRecordMoves,
  resolve,
} from './choiceList'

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

/* The statuses saved now, from get_setup_status: { open, closed }. */
export function getSavedStages(status) {
  const stages = status?.deal_stages ?? []
  return {
    open: stages.filter((stage) => !CLOSED_TYPES.includes(stage.type)),
    closed: stages.filter((stage) => CLOSED_TYPES.includes(stage.type)),
  }
}

/* Stage labels Flow drafted or the user typed, closing ones left out. */
export function getStageChips(labels, open, shown = []) {
  const kept = labels.filter(
    (label) => !CLOSING.test(String(label ?? '').trim()),
  )
  return getChipsFromLabels(kept, open, shown)
}

/* Saved stages that no chip keeps, and where their deals go: [{ status, to, deals }]. */
export function getMoves(draft, open) {
  return getRecordMoves(draft, open, (stage) => stage.deals).map(
    ({ name, to, count }) => ({ status: name, to, deals: count }),
  )
}

/* Each chip's Kanban colour by id: its saved stage's, else the next colour no saved stage keeps. */
export function getStageColors(draft, open) {
  return getChipColors(draft, open, STAGE_COLORS)
}

/* The board the live preview draws: [{ key, label, color, deals, closed }]. */
export function getBoard(draft, { open, closed }) {
  const colors = getStageColors(draft, open)
  const moved = getMoves(draft, open)
  const savedOf = new Map(open.map((stage) => [stage.name, stage]))
  const stages = resolve(draft, open)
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

export function getMoveLine({ status, to, deals }) {
  return deals === 1
    ? __('1 deal in {0} moves to {1}', [status, to])
    : __('{0} deals in {1} move to {2}', [deals.toLocaleString(), status, to])
}
