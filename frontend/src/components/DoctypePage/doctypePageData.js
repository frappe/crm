import { createResource } from 'frappe-ui'

/**
 * What the DocType page shows of `doctype` in a mode (crm.api.doctype_page.get_doctype_page):
 * its standing (standard, custom or core), kind, modes, settings and which of
 * them are locked or changed on this site. `mode` null asks for the page's
 * own mode. Cached per mode, so a reopened page draws at once.
 */
export function createDoctypePageResource(doctype, mode = null) {
  return createResource({
    url: 'crm.api.doctype_page.get_doctype_page',
    method: 'GET',
    params: mode ? { doctype, mode } : { doctype },
    cache: ['doctypePage', doctype, mode].filter(Boolean),
    auto: true,
  })
}

/** The standing badge's label and tooltip: where the mode in view saves. */
export function getStanding(page) {
  const app = page.app_title || page.app
  const label = {
    standard: __('Standard'),
    custom: __('Custom'),
    core: __('Core'),
  }[page.standing]
  return {
    label: page.kind === 'single' ? __('{0} · Single', [label]) : label,
    help: getStandingHelp(page, app),
  }
}

function getStandingHelp(page, app) {
  if (page.standing === 'custom')
    return __(
      'Made on this site. It opens in Design: what you change is saved on the DocType itself.',
    )
  if (page.standing === 'core')
    return __(
      'A Frappe core doctype. CRM layouts can change; its fields and settings cannot.',
    )
  if (page.mode === 'Design' && !page.can_change_settings)
    return __(
      'From {0}. A standard Single has no site changes: it opens in Design, which needs developer mode.',
      [app],
    )
  if (page.mode === 'Design')
    return __("From {0}. Design changes {0}'s code: Save writes its files.", [
      app,
    ])
  return page.developer_mode
    ? __('From {0}. Customize saves for this site only.', [app])
    : __(
        'From {0}. Customize saves for this site only. Changing the DocType itself needs developer mode.',
        [app],
      )
}

/** The line after the badge when this page cannot change everything, or ''. */
export function getStandingLine(page) {
  if (page.standing === 'core')
    return __('Layouts can change here. Fields and settings cannot.')
  if (page.mode === 'Design' && !page.can_change_settings)
    return __('A standard Single changes only in developer mode.')
  return ''
}

/** Whether the page draws a part menu and an editor: a table row or a single has no record page in CRM. */
export function hasLayouts(page) {
  return !['child', 'single', 'virtual'].includes(page?.kind)
}
