import { createResource } from 'frappe-ui'

/**
 * What the DocType page shows of `doctype` (crm.api.doctype_page.get_doctype_page):
 * its standing (standard, custom or core), kind, settings and which of them
 * are locked or changed on this site. Cached, so a reopened page draws at once.
 */
export function createDoctypePageResource(doctype) {
  return createResource({
    url: 'crm.api.doctype_page.get_doctype_page',
    method: 'GET',
    params: { doctype },
    cache: ['doctypePage', doctype],
    auto: true,
  })
}

/** The standing badge's label and tooltip. */
export function getStanding(page) {
  const app = page.app_title || page.app
  return {
    standard: {
      label: __('Standard'),
      help: __('From {0}. What you change here is saved for this site only.', [
        app,
      ]),
    },
    custom: {
      label: __('Custom'),
      help: __(
        'Made on this site. What you change here is saved on the DocType itself.',
      ),
    },
    core: {
      label: __('Core'),
      help: __(
        'A Frappe core doctype. CRM layouts can change; its fields and settings cannot.',
      ),
    },
  }[page.standing]
}

/** Whether the page draws a part menu and an editor: a table row or a single has no record page in CRM. */
export function hasLayouts(page) {
  return !['child', 'single', 'virtual'].includes(page?.kind)
}
