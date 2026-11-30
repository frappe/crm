// Rules the generic record page builds itself from: a doctype's meta, the
// record, and what the user may do with it.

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

/** What the header status shows: 'workflow', 'docstatus', 'status' (a Select field) or null. */
export function getStatusKind(meta) {
  if (getWorkflow(meta)) return 'workflow'
  if (meta?.is_submittable) return 'docstatus'
  const status = meta?.fields?.find((field) => field.fieldname === 'status')
  return status?.fieldtype === 'Select' ? 'status' : null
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
 * The record page's tabs. Emails only for a doctype that takes email; Tasks and
 * Notes only when the doctype's controller adds those rows to its timeline;
 * Connections only when records that open in CRM link here.
 */
export function getRecordTabs({ meta, activities = [], connections = [] }) {
  const has = (type) => activities.some((row) => row.type === type)
  return [
    { value: 'activity', label: 'Activity', iconLeft: 'lucide-activity' },
    hasEmail(meta) && {
      value: 'emails',
      label: 'Emails',
      iconLeft: 'lucide-mail',
      type: 'email',
    },
    {
      value: 'comments',
      label: 'Comments',
      iconLeft: 'lucide-message-square',
      type: 'comment',
    },
    { value: 'details', label: 'Details', iconLeft: 'lucide-file-text' },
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
    connections.length && {
      value: 'connections',
      label: 'Connections',
      iconLeft: 'lucide-link',
    },
  ].filter(Boolean)
}

// Records that point here by a dynamic link only for Frappe's or CRM's own
// bookkeeping, or that another tab already shows: never a Connection.
const NOT_CONNECTIONS = [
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
 * crm.api.record.get_linked_records rows grouped by doctype, each with its
 * route; bookkeeping records and records of a doctype that does not open in
 * CRM are left out.
 */
export function groupConnections(records, getRoute) {
  const groups = new Map()
  for (const record of records) {
    if (NOT_CONNECTIONS.includes(record.reference_doctype)) continue
    const route = getRoute(record.reference_doctype, record.reference_docname)
    if (!route) continue
    const doctype = record.reference_doctype
    if (!groups.has(doctype)) groups.set(doctype, { doctype, records: [] })
    groups.get(doctype).records.push({ ...record, route })
  }
  return [...groups.values()]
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
