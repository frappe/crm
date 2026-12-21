import { PIECES } from './steps'

const TRANSCRIPT_KEY = 'crm-flow-setup-transcript'

/*
 * The setup chat's lines, kept in the browser so a reload shows what went into
 * each step: Flow's questions, the answers, the result lines. `steps` holds the
 * statuses the lines were said under. A new run forgets them.
 */
export function keepTranscript(messages, steps) {
  try {
    localStorage.setItem(TRANSCRIPT_KEY, JSON.stringify({ messages, steps }))
  } catch (error) {
    console.warn('Could not keep the setup chat', error)
  }
}

export function forgetTranscript() {
  try {
    localStorage.removeItem(TRANSCRIPT_KEY)
  } catch {
    // nothing kept
  }
}

/*
 * A section's kept lines up to its last result line: what was said after it
 * belongs to a piece left open, which opens again. None when the section's
 * statuses moved on since (another browser, a reset): its row is drawn from
 * saved data instead.
 */
export function getKeptLines(section, steps) {
  const kept = readTranscript()
  if (!kept) return []
  const pieces = PIECES.filter((entry) => entry.section === section)
  const isSame = pieces.every(
    (entry) => (kept.steps?.[entry.key] ?? null) === (steps[entry.key] ?? null),
  )
  if (!isSame) return []
  const lines = kept.messages.filter((message) => message.section === section)
  const last = lines.findLastIndex((message) => message.kind === 'ok')
  return lines.slice(0, last + 1)
}

function readTranscript() {
  try {
    const kept = JSON.parse(localStorage.getItem(TRANSCRIPT_KEY))
    return Array.isArray(kept?.messages) ? kept : null
  } catch {
    return null
  }
}
