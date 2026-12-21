const PUBLISHED_KEY = 'crm-flow-setup-published-form'

/*
 * The lead form setup opens again: Change, a reload after publishing and
 * before Continue, or a form the site had before setup. `forms` is get_setup_status's list, oldest first; a newer
 * Deal form is not the one setup made.
 */
export function getFormToOpen(forms = []) {
  const form = forms.findLast((entry) => entry.doc_type === 'CRM Lead')
  return form ? { name: form.name, published: Boolean(form.published) } : null
}

/*
 * The form this setup run published, kept in the browser until Continue: a
 * reload goes back to its embed stage, while a form made before opens in the
 * editor. A new run (no steps saved) forgets it.
 */
export function isPublishedThisRun(name) {
  try {
    return Boolean(name) && localStorage.getItem(PUBLISHED_KEY) === name
  } catch {
    return false
  }
}

export function rememberPublished(name) {
  try {
    localStorage.setItem(PUBLISHED_KEY, name)
  } catch (error) {
    console.warn('Could not keep the published form', error)
  }
}

export function forgetPublished() {
  try {
    localStorage.removeItem(PUBLISHED_KEY)
  } catch {
    // nothing kept
  }
}

/*
 * A saved form's public link and embed snippet, read without a write.
 * Keep in step with crm/api/settings/web_forms.py::get_embed_code.
 */
export function getFormLinks(route, title, origin = window.location.origin) {
  const publicUrl = `${origin}/crm-form/${route}`
  return {
    route,
    public_url: publicUrl,
    embed_code: `<iframe src="${escapeHtml(publicUrl)}?embed=1" width="100%" height="640" style="border:0" title="${escapeHtml(title || __('Web form'))}"></iframe>`,
  }
}

// as frappe.utils.escape_html
const HTML_ESCAPES = {
  '&': '&amp;',
  '"': '&quot;',
  "'": '&apos;',
  '>': '&gt;',
  '<': '&lt;',
}

function escapeHtml(text) {
  return text.replace(/[&"'<>]/g, (character) => HTML_ESCAPES[character])
}

const LINK_LATER_KEY = 'crm-flow-setup-form-link-later'

/* "Keep my form, link it later": Ready's Still to do names the step "Link your website form". */
export function isLinkLater() {
  try {
    return localStorage.getItem(LINK_LATER_KEY) === '1'
  } catch {
    return false
  }
}

export function rememberLinkLater() {
  try {
    localStorage.setItem(LINK_LATER_KEY, '1')
  } catch (error) {
    console.warn('Could not keep the link-later choice', error)
  }
}

export function forgetLinkLater() {
  try {
    localStorage.removeItem(LINK_LATER_KEY)
  } catch {
    // nothing kept
  }
}
