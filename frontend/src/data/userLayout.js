import { call, createResource, saveLocal } from 'frappe-ui'

const API = 'crm.api.page_layout'

/** The name of the page script layer that draws the user's own layout, the last one. */
export const USER_LAYOUT = 'user-layout'

/**
 * The user's own layout of a doctype's record page (crm.api.page_layout), a
 * resource kept in memory and in the browser: it loads once per session,
 * alongside the doctype's Form scripts, and a save or reset sets its data.
 * The layout is the layout keys of a page script: `order`, `tabs`,
 * `panelSections` and `quickActions`; `{}` when the user has none.
 */
export function getUserLayout(doctype) {
  const resource = createResource({
    url: `${API}.get_my_page_layout`,
    method: 'GET',
    params: { doctype },
    cache: cacheKey(doctype),
  })
  if (!resource.fetched && !resource.loading && !resource.error)
    resource.fetch()
  return resource
}

export function hasUserLayout(layout) {
  return Boolean(layout) && Object.keys(layout).length > 0
}

/** Saves the user's own layout and returns it as the server keeps it. */
export async function saveUserLayout(doctype, layout) {
  const saved = await call(`${API}.save_my_page_layout`, { doctype, layout })
  setUserLayout(doctype, saved)
  return saved
}

/** Removes the user's own layout, so the page shows the team's. */
export async function resetUserLayout(doctype) {
  await call(`${API}.reset_my_page_layout`, { doctype })
  setUserLayout(doctype, {})
}

// in memory and in IndexedDB, so a reload starts from it too
function setUserLayout(doctype, layout) {
  getUserLayout(doctype).setData(layout)
  saveLocal(JSON.stringify(cacheKey(doctype)), layout)
}

function cacheKey(doctype) {
  return ['Page Layout', doctype]
}
