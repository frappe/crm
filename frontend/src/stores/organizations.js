import { defineStore } from 'pinia'
import { frappeRequest } from 'frappe-ui'
import { reactive } from 'vue'

// name → { name, organization_logo }, loaded only for the organizations a
// screen asks for, one request per batch of asks
// the rows of one list page render over a few ticks
const BATCH_MS = 50
// keeps the GET query string well under nginx's URL limit
const NAMES_PER_REQUEST = 100

export const organizationsStore = defineStore('crm-organizations', () => {
  const organizationsByName = reactive({})
  const requested = new Set()
  let pending = new Set()

  function getOrganization(name) {
    if (name && !requested.has(name)) queueLoad(name)
    return organizationsByName[name]
  }

  function queueLoad(name) {
    requested.add(name)
    if (!pending.size) setTimeout(loadPending, BATCH_MS)
    pending.add(name)
  }

  function loadPending() {
    const names = [...pending]
    pending = new Set()
    for (let start = 0; start < names.length; start += NAMES_PER_REQUEST) {
      loadOrganizations(names.slice(start, start + NAMES_PER_REQUEST))
    }
  }

  async function loadOrganizations(names) {
    try {
      const organizations = await frappeRequest({
        url: '/api/method/frappe.client.get_list',
        method: 'GET',
        params: {
          doctype: 'CRM Organization',
          fields: JSON.stringify(['name', 'organization_logo']),
          filters: JSON.stringify({ name: ['in', names] }),
          limit_page_length: names.length,
        },
      })
      for (const organization of organizations || []) {
        organizationsByName[organization.name] = organization
      }
    } catch {
      // the cell falls back to the name's initials; a later ask tries again
      names.forEach((name) => requested.delete(name))
    }
  }

  // forget what was loaded, so the next ask reads the organization again
  function reload() {
    requested.clear()
    for (const name in organizationsByName) delete organizationsByName[name]
  }

  return { getOrganization, reload }
})
