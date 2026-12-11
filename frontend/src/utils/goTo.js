/** How long after G, with no second key, the Go to list opens, in ms. */
export const GO_TO_WAIT = 450

/**
 * Each row's Go to letter, lowercase, or null when none is left. A row's own
 * `goTo` comes first (an earlier row keeps a letter two rows name); every other
 * row takes the first free letter of its `title`.
 */
export function getGoToLetters(rows) {
  const taken = new Set()
  const named = rows.map((row) => claim(String(row.goTo || ''), taken))
  return rows.map(
    (row, index) => named[index] || claim(String(row.title || ''), taken),
  )
}

/** The rows with their letter as `letter` and as the key chip; rows without one keep no chip. */
export function withGoToLetters(rows) {
  const letters = getGoToLetters(rows)
  return rows.map((row, index) => ({
    ...row,
    letter: letters[index],
    keys: letters[index] ? [letters[index].toUpperCase()] : null,
  }))
}

/** The row whose letter `text` is, or null. */
export function findGoToRow(rows, text) {
  const letter = text.toLowerCase()
  return rows.find((row) => row.letter && row.letter === letter) || null
}

// the first letter a-z of `text` no row has taken yet
function claim(text, taken) {
  const letter = [...text.toLowerCase()].find(
    (char) => /[a-z]/.test(char) && !taken.has(char),
  )
  if (!letter) return null
  taken.add(letter)
  return letter
}
