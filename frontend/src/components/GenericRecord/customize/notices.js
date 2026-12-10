/**
 * What the Arrange page says above the tab it previews (CustomizeNotices):
 * why Save was refused, and which parts the site's script sets in code. A
 * user who arranges their own page (`scope` 'me') reads of the team layout,
 * never of scripts.
 * `state` is useCustomizePage's; `label` is the doctype's, such as "Lead".
 */
export function getNotices(state, label) {
  const openScript = state.script && {
    label: __('Open script'),
    onClick: () => openFormScript(state.script.name),
  }
  const notices = []
  if (state.problems.length) {
    notices.push({
      theme: 'red',
      title: __("The site's {0} script has errors, so nothing was saved", [
        label,
      ]),
      lines: state.problems.map(getProblemLine),
      action: openScript,
    })
  }
  if (state.isCode) {
    notices.push({
      theme: 'amber',
      title: __(
        "The site's {0} script is not a plain object this page can read. Change the layout in the script.",
        [label],
      ),
      action: openScript,
    })
    return notices
  }
  for (const list of ['tabs', 'panelSections', 'quickActions']) {
    const title =
      state.scope === 'me'
        ? getTeamNotice(list, state[list])
        : getCodeNotice(list, state[list])
    if (title) notices.push({ theme: 'gray', title, action: openScript })
  }
  return notices
}

// what the team layout fixes, told to a user who arranges their own page
function getTeamNotice(list, layout) {
  if (!layout?.isOrderCode && !layout?.isItemsCode) return ''
  if (layout.isOrderCode && layout.isItemsCode)
    return __('The team layout fixes this list.')
  const texts = {
    tabs: [
      __(
        'The team layout fixes the tab order. You can still hide and add tabs.',
      ),
      __('The team layout fixes which tabs hide. You can still move them.'),
    ],
    panelSections: [
      __(
        'The team layout fixes the side panel order. You can still hide and add sections.',
      ),
      __('The team layout fixes which sections hide. You can still move them.'),
    ],
    quickActions: [
      __(
        'The team layout fixes the quick action order. You can still hide and add them.',
      ),
      __(
        'The team layout fixes which quick actions hide. You can still move them.',
      ),
    ],
  }[list]
  return layout.isOrderCode ? texts[0] : texts[1]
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

function getCodeNotice(list, layout) {
  if (!layout) return ''
  const isOrder = layout.isOrderCode
  const isItems = layout.isItemsCode
  if (!isOrder && !isItems) return ''
  const texts = {
    tabs: [
      __(
        'Tab order is set in the page script. You can still hide and add tabs.',
      ),
      __('Which tabs hide is set in the page script. You can still move them.'),
    ],
    panelSections: [
      __(
        'Side panel order is set in the page script. You can still hide and add sections.',
      ),
      __(
        'Which sections hide is set in the page script. You can still move them.',
      ),
    ],
    quickActions: [
      __(
        'Quick action order is set in the page script. You can still hide and add them.',
      ),
      __(
        'Which quick actions hide is set in the page script. You can still move them.',
      ),
    ],
  }[list]
  if (isOrder && isItems)
    return __('The page script sets this layout in code. Change it there.')
  return isOrder ? texts[0] : texts[1]
}

function getProblemLine(problem) {
  return problem.line
    ? __('Line {0}: {1}', [problem.line, problem.message])
    : problem.message
}

function openFormScript(name) {
  window.open(`/app/crm-form-script/${encodeURIComponent(name)}`, '_blank')
}
