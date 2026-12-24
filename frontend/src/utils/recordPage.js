// Rules the generic record page builds itself from: a doctype's meta, the
// record, and what the user may do with it.

import {
  getStatusField,
  getStatusLinkDoctype,
  hasStatusColors,
} from '@/utils/recordStatus'

const BREAK_TYPES = ['Section Break', 'Column Break', 'Tab Break']
const NO_VALUE_TYPES = [
  ...BREAK_TYPES,
  'HTML',
  'Button',
  'Image',
  'Fold',
  'Heading',
]
const TABLE_TYPES = ['Table', 'Table MultiSelect']
const ROW_STAMPS = ['creation', 'modified', 'modified_by', 'owner']
// Desk's copy_doc leaves these out of an amended copy too
const NOT_COPIED = [
  'name',
  'owner',
  'creation',
  'modified',
  'modified_by',
  'docstatus',
  'idx',
  'parent',
  'parentfield',
  'parenttype',
  'amended_from',
  '_user_tags',
  '_comments',
  '_assign',
  '_liked_by',
  '_seen',
]

/** The doctype's active workflow, highest priority first; null when it has none. */
export function getWorkflow(meta) {
  return (
    meta?.__workflow_docs?.find((doc) => doc.doctype === 'Workflow') || null
  )
}

/**
 * What the header status shows: 'workflow', 'docstatus', 'status' or null.
 * 'status' is a Select field, or a Link to a doctype whose meta
 * (`statusMeta`) gives each status a colour.
 */
export function getStatusKind(meta, statusMeta = null) {
  if (getWorkflow(meta)) return 'workflow'
  if (meta?.is_submittable) return 'docstatus'
  const status = getStatusField(meta)
  if (status?.fieldtype === 'Select') return 'status'
  const isColoredLink =
    getStatusLinkDoctype(meta) && statusMeta?.name === status.options
  return isColoredLink && hasStatusColors(statusMeta) ? 'status' : null
}

const DOCSTATUS_BADGES = [
  { label: 'Draft', theme: 'gray' },
  { label: 'Submitted', theme: 'blue' },
  { label: 'Cancelled', theme: 'red' },
]
// Workflow State `style` to a frappe-ui theme
const STATE_THEMES = {
  Primary: 'blue',
  Info: 'blue',
  Success: 'green',
  Warning: 'amber',
  Danger: 'red',
  Inverse: 'gray',
}

/** A docstatus's badge: `{ label, theme }`, label untranslated. */
export function getDocstatusBadge(docstatus) {
  return DOCSTATUS_BADGES[docstatus || 0]
}

/** The theme of a workflow state, from its Workflow State `style`. */
export function getWorkflowStateTheme(meta, state) {
  const style = meta?.__workflow_docs?.find(
    (doc) => doc.doctype === 'Workflow State' && doc.name === state,
  )?.style
  return STATE_THEMES[style] || 'gray'
}

/** Whether the header may change the record's status. */
export function canSetStatus(meta, isLocked) {
  return !isLocked && !getStatusField(meta)?.read_only
}

/**
 * The badge after the record's title: its docstatus, its workflow state, or a
 * status the header cannot change (one it can change keeps its picker). Null
 * when there is nothing to show. Labels are untranslated.
 */
export function getStatusBadge(
  meta,
  doc,
  { isLocked = false, statusMeta = null } = {},
) {
  const kind = getStatusKind(meta, statusMeta)
  if (kind === 'docstatus') return getDocstatusBadge(doc?.docstatus)
  if (kind === 'workflow') {
    const state = doc?.[getWorkflow(meta).workflow_state_field]
    if (!state) return null
    return { label: state, theme: getWorkflowStateTheme(meta, state) }
  }
  if (kind === 'status' && doc?.status && !canSetStatus(meta, isLocked)) {
    return { label: doc.status, theme: 'gray' }
  }
  return null
}

export function getRecordTitle(meta, doc, name) {
  return (meta?.title_field && doc?.[meta.title_field]) || doc?.name || name
}

/** A doctype takes email when it appends incoming mail or has an Email field. */
export function hasEmail(meta) {
  return Boolean(
    meta?.email_append_to ||
      meta?.fields?.some((field) => field.options === 'Email'),
  )
}

/**
 * The record page's tabs. Details leads on a desktop, where Activity also
 * holds the comments; a phone opens Details as a sheet and keeps its Comments
 * tab. Emails only for a doctype that takes email; Calls, Tasks and Notes
 * only when the doctype's controller adds those rows to its timeline
 * (Activity leaves tasks out); Connections only when records that open in
 * CRM link here and the side panel has no Connections section.
 */
export function getRecordTabs({
  meta,
  activities = [],
  connections = [],
  isPhone = false,
  hasConnectionsSection = false,
}) {
  const has = (type) => activities.some((row) => row.type === type)
  const details = {
    value: 'details',
    label: 'Details',
    iconLeft: 'lucide-file-text',
  }
  return [
    !isPhone && details,
    {
      value: 'activity',
      label: 'Activity',
      iconLeft: 'lucide-activity',
      hiddenTypes: ['task'],
    },
    hasEmail(meta) && {
      value: 'emails',
      label: 'Emails',
      iconLeft: 'lucide-mail',
      type: 'email',
    },
    isPhone && {
      value: 'comments',
      label: 'Comments',
      iconLeft: 'lucide-message-square',
      type: 'comment',
    },
    isPhone && details,
    has('call') && {
      value: 'calls',
      label: 'Calls',
      iconLeft: 'lucide-phone',
      type: 'call',
    },
    has('task') && {
      value: 'tasks',
      label: 'Tasks',
      iconLeft: 'lucide-square-check',
      type: 'task',
    },
    has('note') && {
      value: 'notes',
      label: 'Notes',
      iconLeft: 'lucide-notebook-pen',
      type: 'note',
    },
    {
      value: 'attachments',
      label: 'Attachments',
      iconLeft: 'lucide-paperclip',
    },
    connections.length &&
      !hasConnectionsSection && {
        value: 'connections',
        label: 'Connections',
        iconLeft: 'lucide-link',
      },
  ].filter(Boolean)
}

/**
 * The rows a timeline tab shows: those of its `type`, else all but its
 * `hiddenTypes` (Activity leaves tasks to the Tasks tab).
 */
export function getTabActivities(activities, tab) {
  if (tab.type) return activities.filter((row) => row.type === tab.type)
  const hidden = tab.hiddenTypes || []
  return activities.filter((row) => !hidden.includes(row.type))
}

/**
 * The side panel's quick actions in row order. Email (where the doctype takes
 * email) and Comment wear their labels while the panel is wide enough; the
 * rest are icons. Attach only on a record the user may change; Print only
 * with print permission.
 */
export function getPanelQuickActions({ canEmail, canAttach, canPrint }) {
  return [
    canEmail && { key: 'email', label: 'Email', icon: 'lucide-mail' },
    { key: 'comment', label: 'Comment', icon: 'lucide-message-square' },
    canAttach && {
      key: 'attach',
      label: 'Attach a file',
      icon: 'lucide-paperclip',
      iconOnly: true,
    },
    canPrint && {
      key: 'print',
      label: 'Print',
      icon: 'lucide-printer',
      iconOnly: true,
    },
    {
      key: 'copyLink',
      label: 'Copy link',
      icon: 'lucide-link',
      iconOnly: true,
    },
  ].filter(Boolean)
}

/** Frappe's print view of a record, in its default print format. */
export function getPrintViewUrl(doctype, name) {
  const query = new URLSearchParams({ doctype, name })
  return `/printview?${query}`
}

// Records that point here by a dynamic link only for Frappe's or CRM's own
// bookkeeping, or that another tab already shows: never a Connection.
export const NOT_CONNECTIONS = [
  'Access Log',
  'Activity Log',
  'Comment',
  'Communication',
  'CRM Call Log',
  'CRM Notification',
  'CRM Task',
  'Document Follow',
  'Email Queue',
  'FCRM Note',
  'File',
  'Notification Log',
  'ToDo',
  'Version',
  'View Log',
  'Workflow Action',
]

/**
 * crm.api.record.get_connections groups, each record with its doctype, name
 * as `reference_docname` and route; bookkeeping doctypes and doctypes that do
 * not open in CRM are left out. `count` may pass the records it holds, and
 * `countCapped` says the count stopped at its limit.
 */
export function groupConnections(groups, getRoute) {
  return groups
    .filter(
      (group) =>
        !NOT_CONNECTIONS.includes(group.doctype) && getRoute(group.doctype),
    )
    .map((group) => ({
      doctype: group.doctype,
      count: group.count,
      countCapped: Boolean(group.count_capped),
      records: group.records.map((record) => ({
        ...record,
        reference_doctype: group.doctype,
        reference_docname: record.name,
        route: getRoute(group.doctype, record.name),
      })),
    }))
}

/**
 * Why the record cannot be edited, or null when it can: no write permission,
 * submitted or cancelled, or a workflow state that only other roles may edit.
 */
export function getLockReason({ meta, doc, canWrite, roles = null }) {
  if (!canWrite) return 'read-only'
  if (doc?.docstatus === 1) return 'submitted'
  if (doc?.docstatus === 2) return 'cancelled'
  const workflow = getWorkflow(meta)
  const state = workflow?.states?.find(
    (row) => row.state === doc?.[workflow.workflow_state_field],
  )
  // roles: null until they load
  if (roles && state?.allow_edit && !roles.includes(state.allow_edit)) {
    return 'workflow'
  }
  return null
}

/**
 * The fields to make read-only: every field of a locked record, but fields
 * allowed on submit stay open on a submitted one. A locked Table field locks
 * its whole grid. The workflow state field is always locked: transitions
 * change it.
 */
export function getLockedFields(meta, reason) {
  const workflow = getWorkflow(meta)
  const fieldnames = workflow ? [workflow.workflow_state_field] : []
  if (!reason) return fieldnames
  for (const field of getValueFields(meta)) {
    if (reason === 'submitted' && field.allow_on_submit) continue
    fieldnames.push(field.fieldname)
  }
  return fieldnames
}

/** The fields changed since load that the user may send to update_record. */
export function getWritableChanges(meta, doc, originalDoc) {
  const changes = {}
  for (const field of getValueFields(meta)) {
    if (field.read_only) continue
    const { fieldname } = field
    if (!isSameValue(doc?.[fieldname], originalDoc?.[fieldname])) {
      changes[fieldname] = doc[fieldname]
    }
  }
  return changes
}

/**
 * An old setupForm script's `updateField`, as the v16 Lead and Deal pages gave
 * it: `(name, value)`, `([names])`, which clears each one, or `({ name: value
 * })`. It saves the record, calls `onSaved` after the save, and puts the old
 * values back when the save fails.
 */
export function createUpdateField(document, onSaved) {
  return (name, value) => {
    const values = getUpdateValues(name, value)
    const oldValues = {}
    for (const field of Object.keys(values)) {
      oldValues[field] = document.doc[field]
    }
    Object.assign(document.doc, values)
    return document.save.submit(null, {
      onSuccess: onSaved,
      onError: () => Object.assign(document.doc, oldValues),
    })
  }
}

function getUpdateValues(name, value) {
  if (Array.isArray(name)) {
    return Object.fromEntries(name.map((field) => [field, '']))
  }
  return typeof name === 'string' ? { [name]: value } : name
}

/**
 * One row per field that either side changed since `original`: what is on the
 * server now (`theirs`) and what the user has (`mine`). `clash` marks a field
 * both changed to different values.
 */
export function getConflictRows(meta, { original, mine, theirs }) {
  // only fields the user can send back are worth a choice
  return getValueFields(meta)
    .filter((field) => !field.read_only)
    .map((field) => {
      const { fieldname } = field
      const isMine = !isSameValue(mine[fieldname], original[fieldname])
      const isTheirs = !isSameValue(theirs[fieldname], original[fieldname])
      return {
        fieldname,
        label: field.label || fieldname,
        isMine,
        isTheirs,
        mine: mine[fieldname],
        theirs: theirs[fieldname],
        clash:
          isMine &&
          isTheirs &&
          !isSameValue(mine[fieldname], theirs[fieldname]),
      }
    })
    .filter((row) => row.isMine || row.isTheirs)
}

/** A draft copy of a cancelled record, as Desk's Amend makes it. */
export function getAmendedCopy(meta, doc, getChildMeta) {
  const copy = { doctype: doc.doctype, amended_from: doc.name, docstatus: 0 }
  for (const field of getValueFields(meta)) {
    if (field.no_copy || NOT_COPIED.includes(field.fieldname)) continue
    const value = doc[field.fieldname]
    copy[field.fieldname] = TABLE_TYPES.includes(field.fieldtype)
      ? (value || []).map((row) => copyRow(row, getChildMeta(field.options)))
      : value
  }
  return copy
}

function copyRow(row, childMeta) {
  const copy = { doctype: row.doctype }
  for (const field of getValueFields(childMeta)) {
    if (field.no_copy || NOT_COPIED.includes(field.fieldname)) continue
    copy[field.fieldname] = row[field.fieldname]
  }
  return copy
}

function getValueFields(meta) {
  return (meta?.fields || []).filter(
    (field) => !NO_VALUE_TYPES.includes(field.fieldtype),
  )
}

function isSameValue(a, b) {
  const empty = (value) => value === undefined || value === null || value === ''
  if (empty(a) && empty(b)) return true
  if (Array.isArray(a) || Array.isArray(b)) {
    return JSON.stringify(getRowValues(a)) === JSON.stringify(getRowValues(b))
  }
  return JSON.stringify(a) === JSON.stringify(b)
}

// Frappe stamps every child row on each save of its parent, and the page adds
// its own `__` keys: neither is a change the user made.
function getRowValues(rows) {
  return (rows || []).map((row) =>
    Object.fromEntries(
      Object.entries(row).filter(
        ([key]) => !ROW_STAMPS.includes(key) && !key.startsWith('__'),
      ),
    ),
  )
}
