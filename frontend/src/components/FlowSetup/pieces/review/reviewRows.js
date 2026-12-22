import { DRAFT_STEPS, getStoredPart } from '../../steps'

/* The review list's rows: one per drafted step, in step order; Check when the part holds Flow's guesses. */
export function getReviewRows(parts = {}) {
  return DRAFT_STEPS.flatMap((entry) => {
    const stored = getStoredPart(entry, parts)
    if (!stored) return []
    return [{ ...getRow(entry, stored), isGuess: hasGuesses(entry, stored) }]
  })
}

/* The drafting rows: every step that takes a part; done once its part is in. */
export function getDraftingRows(parts = {}, working = false) {
  return DRAFT_STEPS.map((entry) => {
    const stored = getStoredPart(entry, parts)
    const state = stored ? 'done' : working ? 'working' : 'waiting'
    return { ...getRow(entry, stored), state }
  })
}

/*
 * Steps with no draft part that are still to do, each opening its piece as it is:
 * the inbox when the drafted channels take email, and a spreadsheet of past leads.
 */
const NEEDS_YOU = [
  {
    key: 'email',
    icon: 'lucide-mail',
    label: () => __('Email inbox'),
    line: () => __('Sign in to your sales inbox'),
    action: () => __('Connect'),
  },
  {
    key: 'import',
    icon: 'lucide-file-spreadsheet',
    label: () => __('Past leads'),
    line: () => __('Add a spreadsheet, if you have one'),
    action: () => __('Upload'),
  },
]

export function getNeedsYouRows(steps, parts = {}) {
  const channels = parts.lead_channels?.values.channels
  return NEEDS_YOU.filter(
    (row) =>
      !steps[row.key] &&
      (row.key !== 'email' || !channels || channels.includes('email')),
  ).map((row) => ({
    key: row.key,
    icon: row.icon,
    label: row.label(),
    line: row.line(),
    action: row.action(),
  }))
}

function getRow(entry, stored) {
  const { icon, label, line } = entry.draft
  return {
    key: entry.key,
    icon,
    label: label(),
    line: stored ? line(stored) : '',
  }
}

function hasGuesses(entry, stored) {
  const parts = Array.isArray(entry.draft.part)
    ? Object.values(stored)
    : [stored]
  return parts.some((part) => part?.guesses?.length)
}
