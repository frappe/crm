import { frappeRequest } from 'frappe-ui'
import { shallowRef } from 'vue'
import router from '@/router'
import {
  getCommandPaletteContext,
  openChildren,
} from '@/composables/useCommandPalette'
import { copyToClipboard } from '@/utils'
import { getDoctypeIcon } from '@/utils/navigation'
import {
  assignedListRoute,
  getFullName,
  getPersonActions,
} from './peopleCommands'

const ICONS = { 'assign-this': 'user-plus', 'copy-email': 'copy' }

// each person's list counts, so their level opens with them at once next time
const countsCache = new Map()

/**
 * A person's row fields: Enter, Right arrow and a phone's tap open their
 * level, which shows at once and adds each list's count once it is known.
 * `canRead(doctype)` says which lists the user may open.
 */
export function personLevel(user, { canRead, track = (command) => command }) {
  const state = { user, canRead, track, counts: shallowRef({}) }
  const level = {
    placeholder: 'Search actions',
    level: true,
    children: async () => {
      loadCounts(state)
      return []
    },
    live: () => getPersonRows(state),
  }
  const command = { ...level, title: getFullName(user) }
  return {
    ...level,
    actions: {
      label: 'Actions',
      command,
      run: () => openChildren(command),
    },
  }
}

async function loadCounts(state) {
  const { user, canRead } = state
  state.counts.value = countsCache.get(user.name) || {}
  const doctypes = ['CRM Lead', 'CRM Deal', 'CRM Task'].filter(canRead)
  try {
    const counts = await Promise.all(
      doctypes.map((doctype) => countAssigned(doctype, user.name)),
    )
    const byDoctype = Object.fromEntries(
      doctypes.map((doctype, index) => [doctype, counts[index]]),
    )
    countsCache.set(user.name, byDoctype)
    state.counts.value = byDoctype
  } catch (error) {
    console.error('Command palette person counts failed', error)
  }
}

function countAssigned(doctype, user) {
  return frappeRequest({
    url: 'frappe.client.get_count',
    method: 'GET',
    params: {
      doctype,
      filters: JSON.stringify({ _assign: ['like', `%${user}%`] }),
    },
  })
}

function getPersonRows(state) {
  const { user, canRead } = state
  // the open record page's Assign to, when the user may assign there
  const assignee = getCommandPaletteContext()
    .map((command) => command.assignee)
    .find(Boolean)
  const actions = getPersonActions(user, {
    assignee,
    canRead,
    counts: state.counts.value,
  })
  return actions.map((action) =>
    state.track(
      {
        id: `person-action-${action.key}`,
        title: action.title,
        translate: false,
        icon: ICONS[action.key] || getDoctypeIcon(action.doctype) || 'list',
        value: action.value,
        perform: () => runPersonAction(action, user, assignee),
      },
      `person-${action.key}`,
    ),
  )
}

function runPersonAction(action, user, assignee) {
  if (action.key === 'assign-this') return assignee.toggle(user.name)
  if (action.key === 'copy-email') return copyToClipboard(user.email)
  return router.push(assignedListRoute(action.doctype, user.name))
}
