import { dialog } from 'frappe-ui'

// The DocType page's two modes (get_doctype_page's `modes`): Design changes
// the DocType itself (an app's code in developer mode, a custom doctype's
// definition), Customize saves this site's changes. The mode lives in the
// URL query, `?mode=design`, only when it is not the one the page opens in,
// so a refresh keeps it and a plain link opens the usual mode.

const QUERY = { Design: 'design', Customize: 'customize' }

/** The mode the URL asks for, 'Design' or 'Customize', or null for the page's own. */
export function parseModeQuery(query) {
  const asked = String(query?.mode || '').toLowerCase()
  return Object.keys(QUERY).find((mode) => QUERY[mode] === asked) || null
}

/** The mode the page opens in: the first one this user may open, Customize first, else Design (read-only). */
export function getDefaultMode(page) {
  return page.modes?.find((each) => !each.refusal)?.mode || 'Design'
}

/** The header switch's options, Design then Customize, when both modes apply; else null (the badge alone). */
export function getModeOptions(page) {
  const allowed = (page?.modes || []).filter((each) => !each.refusal)
  if (allowed.length < 2) return null
  return ['Design', 'Customize'].map((mode) => ({
    label: __(mode),
    value: mode,
  }))
}

/** The URL query that opens `mode`: `mode` left out for the page's own. */
export function getModeQuery(page, query, mode) {
  const rest = withoutMode(query)
  return mode === getDefaultMode(page) ? rest : { ...rest, mode: QUERY[mode] }
}

/** The URL query without its mode: the page's own. */
export function withoutMode(query) {
  return Object.fromEntries(
    Object.entries(query || {}).filter(([key]) => key !== 'mode'),
  )
}

/**
 * Asks what to do with the changes of mode `from` before `to` opens: Cancel,
 * Discard, or Save first (desk v2's question). Resolves true when the switch
 * may go on: after a discard, or a save that `save()` says worked.
 */
export function askModeSwitch({ label, from, to, save, discard }) {
  return new Promise((resolve) => {
    let isAnswered = false
    const answer = (value) => {
      isAnswered = true
      resolve(value)
    }
    dialog.confirm({
      title: __('Save your changes first?'),
      message: __(
        '{0} has changes in {1} that are not saved. {2} starts from what is saved.',
        [label, __(from), __(to)],
      ),
      actions: [
        { label: __('Cancel'), variant: 'ghost', onClick: () => answer(false) },
        {
          label: __('Discard'),
          onClick: () => {
            discard()
            answer(true)
          },
        },
        {
          label: __('Save first'),
          variant: 'solid',
          onClick: async () => answer(await save()),
        },
      ],
      onCancel: () => isAnswered || answer(false),
    })
  })
}

/** The toast after a save: the app files a Design save wrote, the first named. */
export function getSavedMessage(written = []) {
  if (!written.length) return __('Saved')
  if (written.length === 1) return __('Saved. {0} written', [written[0]])
  return __('Saved. {0} and {1} more written', [written[0], written.length - 1])
}
