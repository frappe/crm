// Rules the generic record page follows at phone width.

import { getAmendedCopy } from '@/utils/recordPage'
import { spriteIcon } from '@/utils/spriteIcon'

/** The quick-actions bar shows this many actions, then More. */
export const SHOWN_QUICK_ACTIONS = 4

/**
 * The record's quick actions in bar order. Email only where the doctype takes
 * email; Note and Task only where its timeline shows them.
 */
export function getQuickActions({ canEmail, canNote, canTask, canAttach }) {
  return [
    { key: 'details', label: 'Details', icon: 'lucide-file-text' },
    canEmail && { key: 'email', label: 'Email', icon: 'lucide-mail' },
    { key: 'comment', label: 'Comment', icon: 'lucide-message-square' },
    canNote && { key: 'note', label: 'Note', icon: 'lucide-notebook-pen' },
    canTask && { key: 'task', label: 'Task', icon: 'lucide-square-check' },
    canAttach && { key: 'attach', label: 'Attach', icon: 'lucide-paperclip' },
  ].filter(Boolean)
}

/**
 * The Details sheet's sections: the side panel's first, then the Data Fields
 * layout's without the fields the panel already shows. A tab's label heads its
 * first section when that has none. A script's section with a `component`
 * stays. Nothing collapses, and a heading that says "Details" or repeats the
 * section's only field is left out.
 */
export function getDetailsSections(panelSections = [], tabs = []) {
  const panelFields = new Set(panelSections.flatMap(getFieldnames))
  const layoutSections = tabs.flatMap((tab) =>
    (tab.sections || []).map((section, index) => ({
      ...section,
      label: section.label || (index === 0 ? tab.label : '') || '',
      columns: (section.columns || []).map((column) => ({
        ...column,
        fields: (column.fields || []).filter(
          (field) => !panelFields.has(field?.fieldname),
        ),
      })),
    })),
  )
  return [...panelSections, ...layoutSections]
    .filter((section) => section.component || getFieldnames(section).length)
    .map((section) => ({
      ...section,
      opened: true,
      collapsible: false,
      hideLabel: section.hideLabel || !isUsefulHeading(section),
    }))
}

function getFieldnames(section) {
  return (section.columns || []).flatMap((column) =>
    (column.fields || []).map((field) => field?.fieldname).filter(Boolean),
  )
}

function isUsefulHeading(section) {
  const label = (section.label || '').trim()
  if (!label || label === 'Details') return false
  const fields = (section.columns || []).flatMap(
    (column) => column.fields || [],
  )
  return !(fields.length === 1 && fields[0]?.label === label)
}

/**
 * Which way a finger's sideways move steps through tabs: 1 to the next, -1 to
 * the previous, 0 for a move too short or too vertical to be a swipe.
 */
export function getSwipeStep(dx, dy) {
  if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return 0
  return dx < 0 ? 1 : -1
}

/** The values a duplicate starts from: an amended copy without its link to the original. */
export function getDuplicateValues(meta, doc, getChildMeta) {
  const values = getAmendedCopy(meta, doc, getChildMeta)
  delete values.amended_from
  delete values.docstatus
  return values
}

/**
 * What tapping a field's action does, with a translated label: open a
 * website, call a number or write an email. `null` when the field has no action or no value. An Email field
 * opens the record's own composer (`composer: true`) when the doctype takes
 * email, else the mail app.
 */
export function getFieldAction(field, value, { canEmail = false } = {}) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return null
  if (field.fieldtype === 'Phone' || field.options === 'Phone') {
    const href = `tel:${text.replace(/[^\d+]/g, '')}`
    return { icon: 'lucide-phone', label: __('Call'), href }
  }
  if (field.options === 'Email') {
    const label = __('Write an email')
    if (canEmail) return { icon: 'lucide-mail', label, composer: true }
    return { icon: 'lucide-mail', label, href: `mailto:${text}` }
  }
  if (field.options === 'URL' || /^https?:\/\//i.test(text)) {
    const href = /^https?:\/\//i.test(text) ? text : `https://${text}`
    return { icon: 'lucide-arrow-up-right', label: __('Open website'), href }
  }
  return null
}

/**
 * The page's header actions as More sheet groups, as the desktop header groups
 * them: plain actions first, unheaded; then each entry with a `buttonLabel` or
 * `group`, or a menu (`items`) with neither, under that heading (or its own
 * label). Entries with one heading share a group; a menu adds its items.
 */
export function getHeaderActionGroups(actions = []) {
  const plain = { group: 'Actions', hideLabel: true, options: [] }
  const headed = new Map()
  for (const action of actions) {
    const items = action.items || action.options
    const heading =
      action.buttonLabel || action.group || (items && action.label)
    if (!heading) {
      plain.options.push(toActionOption(action))
      continue
    }
    if (!headed.has(heading)) {
      headed.set(heading, {
        group: heading,
        hideLabel: Boolean(action.hideLabel),
        options: [],
      })
    }
    headed.get(heading).options.push(...(items || [action]).map(toActionOption))
  }
  return [plain, ...headed.values()].filter((group) => group.options.length)
}

// a header action's onClick gets a close callback, as the desktop's does
function toActionOption({ label, icon, theme, disabled, onClick }) {
  return {
    label,
    icon: spriteIcon(icon),
    theme,
    disabled,
    onClick: () => onClick?.(() => {}),
  }
}

/**
 * A linkedList tab's records as one Connections group: each row titled by the
 * doctype's title field, else its name. "+ New" fills the tab's link field.
 */
export function getLinkedListGroup(linkedList, response, titleField, getRoute) {
  const { doctype, fieldname, value } = linkedList
  // as in Connections, a record with no page to open is left out
  const records = (response?.records || [])
    .map((row) => ({
      reference_docname: row.name,
      title: String((titleField && row[titleField]) || row.name),
      route: getRoute(doctype, row.name),
    }))
    .filter((row) => row.route)
  return {
    doctype,
    records,
    total: response?.total ?? records.length,
    newValues: { [fieldname]: value },
  }
}

/**
 * The Details sheet's sections in runs: consecutive field sections share one
 * `{ sections }` block, and a script's section with a `component` is its own
 * `{ section }` block.
 */
export function getDetailsBlocks(sections = []) {
  const blocks = []
  for (const section of sections) {
    const last = blocks.at(-1)
    if (section.component) blocks.push({ key: section.name, section })
    else if (last?.sections) last.sections.push(section)
    else blocks.push({ key: section.name, sections: [section] })
  }
  return blocks
}

/**
 * How Attach uploads, from crm.api.get_file_uploader_defaults as the desktop
 * uploader reads them: private unless the doctype makes attachments public,
 * and only the allowed file types up to the size limit.
 */
export function getAttachOptions(defaults) {
  const types = defaults?.allowed_file_types
  return {
    isPrivate: !defaults?.make_attachments_public,
    fileTypes: types ? types.split('\n').map((type) => `.${type}`) : [],
    maxFileSize: defaults?.max_file_size || 0,
  }
}

/** Why a picked file cannot be attached, in the desktop uploader's words; `null` when it can. */
export function getAttachError(file, { fileTypes = [], maxFileSize = 0 }) {
  const name = file.name.toLowerCase()
  if (
    fileTypes.length &&
    !fileTypes.some((type) => name.endsWith(type.toLowerCase()))
  ) {
    return __('File "{0}" was skipped because of invalid file type', [
      file.name,
    ])
  }
  if (maxFileSize && file.size >= maxFileSize) {
    return __('File "{0}" was skipped because size exceeds {1} MB', [
      file.name,
      maxFileSize / (1024 * 1024),
    ])
  }
  return null
}

/**
 * Whether the page offers to start a record of a doctype: the user has create
 * permission on it, and its meta (when given) is not "User Cannot Create".
 */
export function canCreateRecord(hasPermission, meta = null) {
  return Boolean(hasPermission) && !meta?.in_create
}

/**
 * The values a new linked record starts from so that it links to this one: its
 * Link field to the doctype, else a Dynamic Link pair. `null` when nothing in
 * `fields` can point here.
 */
export function getNewLinkedValues(fields = [], doctype, name) {
  const link = fields.find(
    (field) => field.fieldtype === 'Link' && field.options === doctype,
  )
  if (link) return { [link.fieldname]: name }
  const dynamic = fields.find(
    (field) =>
      field.fieldtype === 'Dynamic Link' &&
      fields.some((other) => other.fieldname === field.options),
  )
  if (dynamic) return { [dynamic.options]: doctype, [dynamic.fieldname]: name }
  return null
}
