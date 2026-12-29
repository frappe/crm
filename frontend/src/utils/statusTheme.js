// Ported from desk v2's statusTheme.ts. CRM's Badge has no orange, so orange is amber.

const STYLE_THEMES = {
  Success: 'green',
  Warning: 'amber',
  Danger: 'red',
  Primary: 'blue',
  Info: 'blue',
}

const STATE_COLOR_THEMES = {
  Blue: 'blue',
  Cyan: 'blue',
  'Light Blue': 'blue',
  Purple: 'blue',
  Gray: 'gray',
  Green: 'green',
  Orange: 'amber',
  Yellow: 'amber',
  Red: 'red',
  Pink: 'red',
}

// Desk v1's `guess_style`: the first group with a word inside the value wins.
const WORD_THEMES = [
  ['amber', ['Pending', 'Review', 'Medium', 'Not Approved']],
  ['red', ['Open', 'Urgent', 'High', 'Failed', 'Rejected', 'Error']],
  [
    'green',
    [
      'Closed',
      'Finished',
      'Converted',
      'Completed',
      'Complete',
      'Confirmed',
      'Approved',
      'Yes',
      'Active',
      'Available',
      'Paid',
      'Success',
    ],
  ],
  ['blue', ['Submitted']],
]

const statusMetas = new WeakMap()

/**
 * The status parts of a `getdoctype` meta: fields, states, and the workflow's
 * state field and styles, read from `__workflow_docs` (highest priority workflow first).
 */
export function getStatusMeta(meta) {
  if (!meta) return null
  if (!statusMetas.has(meta)) statusMetas.set(meta, readStatusMeta(meta))
  return statusMetas.get(meta)
}

/** The theme of a workflow state: its Workflow State's style, else gray. */
export function getWorkflowTheme(statusMeta, state) {
  return STYLE_THEMES[statusMeta?.workflow_state_styles?.[state]] || 'gray'
}

/** The theme of a list cell, or null when the column is not the workflow state or `status` field. */
export function getListStatusTheme(statusMeta, fieldname, value) {
  if (value == null || value === '') return null
  const text = String(value)
  if (fieldname === statusMeta?.workflow_state_field) {
    return getWorkflowTheme(statusMeta, text)
  }
  if (fieldname !== 'status' || !isPlainStatus(statusMeta, fieldname)) {
    return null
  }
  const color = statusMeta?.states?.find((state) => state.title === text)?.color
  return STATE_COLOR_THEMES[color] || guessTheme(text)
}

function readStatusMeta(meta) {
  const docs = meta.__workflow_docs || []
  const workflow = docs.find((doc) => doc.doctype === 'Workflow')
  const styles = Object.fromEntries(
    docs
      .filter((doc) => doc.doctype === 'Workflow State' && doc.style)
      .map((doc) => [doc.name, doc.style]),
  )
  return {
    fields: meta.fields || [],
    states: meta.states || [],
    workflow_state_field:
      meta.workflow_state_field ?? workflow?.workflow_state_field ?? null,
    workflow_state_styles: meta.workflow_state_styles ?? styles,
  }
}

function guessTheme(text) {
  const match = WORD_THEMES.find(([, words]) =>
    words.some((word) => text.includes(word)),
  )
  return match?.[0] || 'gray'
}

// A Link status (CRM's) keeps its own look, and a long-text one is no badge.
function isPlainStatus(statusMeta, fieldname) {
  const field = statusMeta?.fields?.find((one) => one.fieldname === fieldname)
  return field?.fieldtype === 'Select' || field?.fieldtype === 'Data'
}
