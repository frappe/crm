import { frappeRequest, toast } from 'frappe-ui'
import { shallowRef } from 'vue'
import router from '@/router'
import { openChildren } from '@/composables/useCommandPalette'
import { getStatusIcon } from '@/composables/useRecordStatus'
import { hasCreatePermission } from '@/data/permission'
import { openActivityForm } from '@/data/recordActivities'
import { setRecordValue } from '@/data/recordValue'
import { usersStore } from '@/stores/users'
import { copyToClipboard } from '@/utils'
import { openEmailAway } from '@framework/ui/components/Composer'
import { getRecordActions, getRecordContact } from './recordActions'
import { assignCommand } from './recordCommands'

// get_record_actions answers, so a record's level opens with them at once next time
const factsCache = new Map()

const ACTION_ROWS = {
  open: { title: 'Open', icon: 'arrow-up-right' },
  'new-tab': { title: 'Open in new tab', icon: 'external-link' },
  assign: { title: 'Assign to', icon: 'user-plus' },
  status: { title: 'Change status', icon: 'circle-dot' },
  'log-call': { title: 'Log a call', icon: 'phone' },
  email: { title: 'Write an email', icon: 'mail' },
  'copy-email': { title: 'Copy email', icon: 'copy' },
  'copy-phone': { title: 'Copy phone', icon: 'copy' },
  'copy-link': { title: 'Copy link', icon: 'link' },
}

/**
 * A found record's Right arrow (a phone's chevron): a level of its actions
 * that opens at once and fills in once get_record_actions answers. `row` is a
 * search row (`doctype`, `name`, `title`, its searched fields), `to` its route.
 */
export function recordActionsTab(
  row,
  to,
  { phone, track = (command) => command },
) {
  const state = { facts: shallowRef(null), row, to, phone, track }
  // `level` keeps a phone from showing the rows, none yet, as a sheet
  const level = {
    title: row.title,
    placeholder: 'Search actions',
    level: true,
    children: async () => {
      loadFacts(state)
      return []
    },
    live: () => getActionRows(state),
  }
  return {
    label: 'Actions',
    command: level,
    run: () => openChildren(level),
  }
}

function factsKey(row) {
  return JSON.stringify([row.doctype, row.name])
}

async function loadFacts(state) {
  const { row } = state
  state.facts.value = factsCache.get(factsKey(row)) || null
  try {
    const facts = await frappeRequest({
      url: 'crm.api.command_palette.get_record_actions',
      method: 'GET',
      params: { doctype: row.doctype, name: row.name },
    })
    factsCache.set(factsKey(row), facts)
    state.facts.value = facts
  } catch (error) {
    console.error('Command palette record actions failed', error)
  }
}

function getActionRows(state) {
  const { row, phone } = state
  const facts = state.facts.value
  const { getUser } = usersStore()
  const assignees = facts?._assign || []
  const actions = getRecordActions(row, facts, {
    phone,
    canLogCall: hasCreatePermission('CRM Call Log'),
    assigneeNames: assignees.map((user) => getUser(user).full_name || user),
  })
  return actions.map((action) =>
    state.track(toCommand(state, action), `record-${action.key}`),
  )
}

function toCommand(state, { key, value }) {
  const { row } = state
  const base = {
    ...ACTION_ROWS[key],
    id: `record-action-${key}`,
    value: value || undefined,
    // Assign to and Change status have a chevron: every value ends before its lane
    chevronLane: true,
  }
  if (key === 'assign') return { ...assignRow(state), ...base }
  if (key === 'status')
    return { ...base, children: async () => statusRows(state) }
  return { ...base, perform: () => ACTION_RUNS[key](state, row, value) }
}

const ACTION_RUNS = {
  open: (state) => router.push(state.to),
  'new-tab': (state) => window.open(hrefOf(state.to), '_blank', 'noopener'),
  'log-call': (state, row) =>
    openActivityForm('logCall', row.doctype, row.name),
  email: (state, row) =>
    openEmailAway(
      row.doctype,
      row.name,
      getRecordContact(row, state.facts.value).email,
    ),
  'copy-email': (state, row, value) => copyToClipboard(value),
  'copy-phone': (state, row, value) => copyToClipboard(value),
  'copy-link': (state) =>
    copyToClipboard(new URL(hrefOf(state.to), window.location.origin).href),
}

function hrefOf(to) {
  return router.resolve(to).href
}

// the record page's Assign to, on this record: its people with the assigned ones checked
function assignRow(state) {
  const { row } = state
  const command = assignCommand({
    group: 'Record',
    doctype: row.doctype,
    docname: row.name,
    assignees: {
      get data() {
        return (state.facts.value?._assign || []).map((name) => ({ name }))
      },
      reload: () => loadFacts(state),
    },
    onAssigneesChanged: (user, assigned) => {
      const { getUser } = usersStore()
      const name = getUser(user).full_name || user
      toast.success(
        assigned ? __('Assigned to {0}', [name]) : __('Unassigned {0}', [name]),
      )
    },
  })
  const { children, keywords, placeholder } = command
  return { children, keywords, placeholder }
}

// the record page's statuses, the current one checked; the change runs the record's own hooks
function statusRows(state) {
  const { row } = state
  const facts = state.facts.value
  return facts.statuses.map((option) => ({
    id: `record-action-status-${option.name}`,
    title: __(option.name),
    translate: false,
    icon: getStatusIcon(option.color) || 'circle-dot',
    checked: option.name === facts.status,
    perform: async () => {
      if (!(await setRecordValue(row.doctype, row.name, 'status', option.name)))
        return
      factsCache.set(factsKey(row), { ...facts, status: option.name })
      toast.success(__('Status set to {0}', [__(option.name)]))
    },
  }))
}
