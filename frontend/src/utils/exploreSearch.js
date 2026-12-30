const COMMON_WORDS = new Set([
  'a',
  'an',
  'and',
  'can',
  'do',
  'every',
  'for',
  'has',
  'have',
  'how',
  'i',
  'in',
  'is',
  'me',
  'my',
  'of',
  'on',
  'the',
  'to',
  'want',
  'when',
  'with',
])

function words(text) {
  return (
    text
      .toLocaleLowerCase()
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .match(/[\p{L}\p{N}]+/gu) || []
  )
}

function matchWeight(token, terms) {
  if (terms.includes(token)) return 1
  return token.length > 2 && terms.some((term) => term.startsWith(token))
    ? 0.65
    : 0
}

export function searchExplore(entries, query) {
  const tokens = [
    ...new Set(words(query).filter((word) => !COMMON_WORDS.has(word))),
  ]
  if (!query.trim()) return entries
  if (!tokens.length) return []
  return entries
    .map((entry) => ({ entry, score: scoreEntry(entry, tokens) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ entry }) => entry)
}

function scoreEntry(entry, tokens) {
  const title = words(entry.title)
  const details = words([entry.summary, ...entry.keywords].join(' '))
  const weights = tokens.map(
    (token) => matchWeight(token, title) * 2 + matchWeight(token, details),
  )
  const matched = weights.filter(Boolean).length
  if (matched < Math.ceil(tokens.length / 2)) return 0
  return matched * 4 + weights.reduce((total, weight) => total + weight, 0)
}
