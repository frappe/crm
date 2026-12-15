/**
 * What the Arrange page says under its tab bar (CustomizeNotices): why Save
 * was refused, and that the site's script is not a plain object it can
 * read. What the team's script fixes in code shows on the items it fixes
 * (getLockNote), not here.
 * `state` is useCustomizePage's; `openScript(name)` opens a script in the
 * Page scripts dialog, for a user who may (none for others).
 */
export function getNotices(state, openScript = null) {
  const scriptAction = state.script &&
    openScript && {
      label: __('Open script'),
      onClick: () => openScript(state.script.name),
    }
  const notices = []
  if (state.problems.length) {
    notices.push({
      theme: 'red',
      title: __("The site's page script has errors, so nothing was saved"),
      lines: state.problems.map(getProblemLine),
      action: scriptAction,
    })
  }
  if (state.isCode) {
    notices.push({
      theme: 'amber',
      title: __(
        "The site's page script is not a plain object this page can read. Change the layout in the script.",
      ),
      action: scriptAction,
    })
  }
  return notices
}

/**
 * What a menu item says when the team's script fixes it in code: "Set by
 * team" to a user who arranges their own page, "Set in page script" to a
 * System Manager who arranges it for everyone.
 */
export function getLockNote(scope) {
  return scope === 'everyone' ? __('Set in page script') : __('Set by team')
}

/**
 * The quiet line under the Arrange page hint, when an enabled old-format
 * script can also change the layout. It does not say "script": a user who
 * arranges only their own page may not know about scripts.
 */
export function getFootnote(state) {
  return state.hasOldScript
    ? __('Other page settings can also move or hide items here.')
    : ''
}

function getProblemLine(problem) {
  return problem.line
    ? __('Line {0}: {1}', [problem.line, problem.message])
    : problem.message
}
