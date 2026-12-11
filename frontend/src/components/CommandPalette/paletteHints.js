/** What Tab does on the highlighted row: its own action, else Ask Flow; null for nothing. */
export function getTabLabel(active, canAsk) {
  if (active?.tab) return active.tab.label
  return canAsk ? 'Ask Flow' : null
}

/**
 * The footer's keys, following the highlighted row `active`: its Tab action,
 * New tab when it is a link, and Backspace and Esc stepping out of a level
 * (`step`), the `scope` or the typed text. `query` is the typed text; `newTabKey` Ctrl or ⌘.
 */
export function getPaletteHints({
  active,
  canAsk,
  step,
  scope,
  query,
  newTabKey,
}) {
  const tab = getTabLabel(active, canAsk)
  const backspace = step ? 'Back' : scope && !query && 'All records'
  return [
    { keys: ['↑', '↓'], label: 'Navigate' },
    { keys: ['↵'], label: 'Select' },
    ...(tab ? [{ keys: ['Tab'], label: tab }] : []),
    ...(active?.to ? [{ keys: [newTabKey, '↵'], label: 'New tab' }] : []),
    ...(backspace ? [{ keys: ['⌫'], label: backspace }] : []),
    { keys: ['esc'], label: escapeLabel(step, scope, query), trailing: true },
  ]
}

function escapeLabel(step, scope, query) {
  if (step || scope) return 'Back'
  return query ? 'Clear' : 'Close'
}
