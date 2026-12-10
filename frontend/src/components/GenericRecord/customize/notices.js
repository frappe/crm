/**
 * What the Customize page says under its tab bar (CustomizeNotices): why Save
 * was refused, which parts the site's script sets in code, else how to use it.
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
      title: __("This page can't change the site's script"),
      description: __(
        "The site's {0} script is not a plain object this page can read. Change the layout in the script.",
        [label],
      ),
      action: openScript,
    })
    return notices
  }
  for (const [list, noun] of [
    ['tabs', __('tabs')],
    ['panelSections', __('side panel sections')],
  ]) {
    notices.push(...getCodeNotices(state[list], noun, label, openScript))
  }
  if (!notices.length) {
    notices.push({
      theme: 'gray',
      title: __('Drag a tab or a side panel section to move it'),
      description: __('Hover one to hide it. Fields stay where they are.'),
    })
  }
  return notices
}

/** The quiet line under the notices. */
export function getFootnote(state) {
  return state.hasOldScript
    ? __('An older script also changes this page and may override the order.')
    : ''
}

function getCodeNotices(list, noun, label, action) {
  const notices = []
  if (list?.isOrderCode) {
    notices.push({
      theme: 'amber',
      title: __("{0} can't be dragged here", [capitalize(noun)]),
      description: __(
        "The site's {0} script works out the order of its {1} in code. You can still hide and show them.",
        [label, noun],
      ),
      action,
    })
  }
  if (list?.isHiddenCode) {
    notices.push({
      theme: 'amber',
      title: __("{0} can't be hidden here", [capitalize(noun)]),
      description: __("The site's {0} script sets which {1} hide in code.", [
        label,
        noun,
      ]),
      action,
    })
  }
  return notices
}

function getProblemLine(problem) {
  return problem.line
    ? __('Line {0}: {1}', [problem.line, problem.message])
    : problem.message
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function openFormScript(name) {
  window.open(`/app/crm-form-script/${encodeURIComponent(name)}`, '_blank')
}
