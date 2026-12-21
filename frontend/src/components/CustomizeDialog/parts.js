/**
 * The parts the Customize dialog edits, one CRM Fields Layout type each. A part
 * is `{ key, type, doctype, parentDoctype, label, title, icon }`: `type` is the
 * API's part, `doctype` the one whose layout it is (a table's child doctype for
 * a row part), `label` its name in the switcher and `title` in the header.
 */

const ROW_PREFIX = 'Grid Row:'

// the parts drawn as a panel's sections, with no tabs
const PANEL_PARTS = ['Side Panel', 'Inbox Panel']
/** The doctypes the Inbox opens, each with an Inbox Panel part. */
export const INBOX_PANEL_DOCTYPES = ['CRM Lead', 'CRM Deal']

/** The key of a table's row part: its layout is kept per child doctype. */
export function rowPartKey(childDoctype) {
  return ROW_PREFIX + childDoctype
}

export function isFormPart(part) {
  return !isPanelPart(part)
}

/** A panel's part, Side Panel or Inbox Panel: sections in one column, with no tabs. */
export function isPanelPart(part) {
  return PANEL_PARTS.includes(part.type)
}

/**
 * The switcher's groups, `[{ group, hideLabel, parts }]`. A record page has
 * Record page (Details, Side panel), Inbox (a lead's or a deal's Inbox panel),
 * Forms (Quick entry, Required fields) and Table rows; a record that opens in a dialog has one Record dialog part (its
 * Quick Entry layout) and Required fields. `tables` come from
 * get_layout_parts: a table gets a row part when a form part of this doctype
 * places it, or when it is the part `currentKey` names (a gear opened it).
 * The Table rows group is absent with no such table.
 */
export function getPartGroups({
  doctype,
  isDialogRecord = false,
  tables = [],
  currentKey = null,
}) {
  const own = (type, label, icon) => ({
    key: type,
    type,
    doctype,
    label,
    title: label,
    icon,
  })
  const requiredFields = own(
    'Required Fields',
    __('Required fields'),
    'lucide-asterisk',
  )
  const groups = isDialogRecord
    ? [
        {
          group: 'forms',
          hideLabel: true,
          parts: [
            own('Quick Entry', __('Record dialog'), 'lucide-app-window'),
            requiredFields,
          ],
        },
      ]
    : [
        {
          group: __('Record page'),
          parts: [
            own('Details', __('Details'), 'lucide-file-text'),
            own('Side Panel', __('Side panel'), 'lucide-panel-right'),
          ],
        },
        INBOX_PANEL_DOCTYPES.includes(doctype) && {
          group: __('Inbox'),
          parts: [own('Inbox Panel', __('Inbox panel'), 'lucide-inbox')],
        },
        {
          group: __('Forms'),
          parts: [
            own('Quick Entry', __('Quick entry'), 'lucide-square-plus'),
            requiredFields,
          ],
        },
      ].filter(Boolean)
  const rows = getRowParts(doctype, isDialogRecord, tables, currentKey)
  if (rows.length) groups.push({ group: __('Table rows'), parts: rows })
  return groups
}

function getRowParts(doctype, isDialogRecord, tables, currentKey) {
  const formParts = isDialogRecord
    ? ['Quick Entry']
    : ['Details', 'Quick Entry']
  const seen = new Set()
  return tables
    .filter((table) => {
      const key = rowPartKey(table.doctype)
      const isShown =
        key === currentKey ||
        table.placed_in.some((part) => formParts.includes(part))
      if (!isShown || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map((table) => rowPart(doctype, table))
}

/** A table's row part; `table` is `{ fieldname, label, doctype, used_by }`. */
export function rowPart(parentDoctype, table) {
  const label = __(table.label)
  return {
    key: rowPartKey(table.doctype),
    type: 'Grid Row',
    doctype: table.doctype,
    parentDoctype,
    fieldname: table.fieldname,
    label,
    title: __('{0} · Row', [label]),
    icon: 'lucide-rows-3',
    usedBy: table.used_by || [],
  }
}

export function findPart(groups, key) {
  return groups.flatMap((group) => group.parts).find((part) => part.key === key)
}
