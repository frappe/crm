/*
 * The lead form setup opens again: Change, or a reload after publishing and
 * before Continue. `forms` is get_setup_status's list, oldest first; a newer
 * Deal form is not the one setup made.
 */
export function getFormToOpen(forms = []) {
  const form = forms.findLast((entry) => entry.doc_type === 'CRM Lead')
  return form ? { name: form.name, published: Boolean(form.published) } : null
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
