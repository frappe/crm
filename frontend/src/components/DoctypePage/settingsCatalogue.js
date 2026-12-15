// The DocType page's Settings tab: get_doctype_page's settings in four
// sections, each of groups of one-line rows. A row is `{ key, label, help,
// show }`: `key` is the DocType property (or a made-up key for a row of two),
// `help` the label's tooltip, `show` how its value reads (see formatSetting)
// and which control edits it (SettingControl.vue). `fixed` rows never change
// here; `kinds` limits a row to those doctype kinds, `notKinds` hides it for
// them; `fieldtypes` limits a field picker; `target` is a link row's doctype
// and `placeholder` what its picker says while empty.

const row = (key, label, help, show = 'check', extra = {}) => ({
  key,
  label,
  help,
  show,
  ...extra,
})

const GROUPS = {
  naming: [
    row('naming', 'Naming rule', 'How each new record gets its ID.', 'naming'),
    row(
      'allow_rename',
      'Allow rename',
      'People who can write a record can rename it.',
    ),
  ],
  record: [
    row(
      'kind',
      'Kind',
      'Set when the DocType is made. It cannot change here.',
      'kind',
      { fixed: true },
    ),
    row(
      'module',
      'Module',
      'The module, and so the app, that owns the DocType.',
      'text',
      { fixed: true },
    ),
    row(
      'description',
      'Description',
      'One sentence on what a record is.',
      'text',
    ),
    row(
      'title_field',
      'Title field',
      'Lists, links and headings show it instead of the ID.',
      'field',
      { notKinds: ['child'] },
    ),
    row(
      'image_field',
      'Image field',
      'The picture lists, links and the heading show.',
      'field',
      { fieldtypes: ['Attach Image'] },
    ),
    row(
      'show_title_field_in_link',
      'Show the title in links',
      'A Link field shows the title, not the ID.',
    ),
    row(
      'translated_doctype',
      'Translate link values',
      'Link fields show the translated record name.',
    ),
    row(
      'editable_grid',
      'Edit rows in the table',
      'A table of these rows is edited in place, not row by row in a dialog.',
      'check',
      { kinds: ['child'] },
    ),
  ],
  creating: [
    row(
      'quick_entry',
      'Quick entry',
      'A new record opens in a dialog of the Quick entry layout.',
    ),
    row('allow_copy', 'Allow duplicate', "A record's menu has Duplicate."),
    row(
      'allow_auto_repeat',
      'Auto repeat',
      'A record can repeat on a schedule.',
    ),
    row(
      'queue_in_background',
      'Submit in the background',
      'Submit and cancel run as background jobs.',
      'check',
      { kinds: ['submittable'] },
    ),
  ],
  tracking: [
    row(
      'track_changes',
      'Track changes',
      "Keeps each save's changes in the record's activity.",
    ),
    row('track_views', 'Track views', 'Notes who opened each record.'),
    row(
      'track_seen',
      'Track seen',
      'Marks a record seen once each person opens it.',
    ),
  ],
  attachments: [
    row(
      'max_attachments',
      'Most attachments',
      'Files one record can hold. 0 is no limit.',
      'limit',
    ),
    row(
      'make_attachments_public',
      'Public by default',
      'New attachments are public files.',
    ),
    row(
      'force_private_attachments',
      'Always private',
      'Every attachment is a private file.',
    ),
    row(
      'protect_attached_files',
      'Protect attached files',
      "A submitted record's files cannot be removed.",
    ),
    row(
      'enable_upload_first_workflow',
      'Upload files first',
      'A new record can start from an uploaded file.',
    ),
  ],
  list: [
    row(
      'sort',
      'Default sort',
      'The order a list opens in when a view sets none.',
      'sort',
      { notKinds: ['child'] },
    ),
    row(
      'search_fields',
      'Search by',
      "A Link field's search matches these fields as well as the ID.",
      'fields',
      { notKinds: ['child'] },
    ),
    row(
      'show_name_in_global_search',
      'Find by ID in search',
      'The command palette finds records by their ID.',
    ),
    row(
      'show_image_in_link',
      'Show the image in links',
      "A Link field's search shows each record's image.",
    ),
    row(
      'link_display_mode',
      'Link fields load',
      'How a Link field to this DocType loads its records: as you type, or the whole list at once (for short lists). Needs Combobox fields on in System Settings.',
      'linkMode',
    ),
  ],
  import: [
    row(
      'allow_import',
      'Allow import',
      'Records can come in from a spreadsheet through Data Import.',
    ),
  ],
  email: [
    row(
      'email_append_to',
      'Add incoming email to records',
      'A reply by email lands on the record it answers.',
    ),
    row(
      'subject_field',
      'Subject field',
      'The field an incoming email matches its subject to.',
      'field',
    ),
    row(
      'sender_field',
      'Sender field',
      "The field that holds the sender's email address.",
      'field',
    ),
    row(
      'default_email_template',
      'Email template',
      'The template a new email starts from.',
      'link',
      { target: 'Email Template', placeholder: 'Pick a template' },
    ),
    row(
      'default_print_format',
      'Print format',
      'The format Print opens with.',
      'link',
      { target: 'Print Format', placeholder: 'Pick a print format' },
    ),
  ],
}

/** The sections, `{ key, label, icon, groups: [{ label, rows }] }`, in order. */
export const SETTINGS_SECTIONS = [
  section('naming', 'Naming', 'lucide-hash', [['Naming', GROUPS.naming]]),
  section('form', 'Form', 'lucide-file-text', [
    ['Record', GROUPS.record],
    ['Creating', GROUPS.creating],
    ['Tracking', GROUPS.tracking],
    ['Attachments', GROUPS.attachments],
  ]),
  section('list', 'List and search', 'lucide-list', [
    ['List and search', GROUPS.list],
    ['Import', GROUPS.import],
  ]),
  section('email', 'Email and print', 'lucide-mail', [
    ['Email and print', GROUPS.email],
  ]),
]

function section(key, label, icon, groups) {
  return {
    key,
    label,
    icon,
    groups: groups.map(([groupLabel, rows]) => ({ label: groupLabel, rows })),
  }
}

/** The section `key` names, else the first. */
export function findSection(key) {
  return (
    SETTINGS_SECTIONS.find((one) => one.key === key) || SETTINGS_SECTIONS[0]
  )
}

/** A section's groups with the rows `kind` has (get_doctype_page's kind). */
export function getSectionGroups(key, kind) {
  return findSection(key)
    .groups.map((group) => ({
      ...group,
      rows: group.rows.filter(
        (one) =>
          (!one.kinds || one.kinds.includes(kind)) &&
          !one.notKinds?.includes(kind),
      ),
    }))
    .filter((group) => group.rows.length)
}

// the DocType properties a row of two shows
const ROW_PROPERTIES = {
  naming: ['naming_rule', 'autoname'],
  sort: ['sort_field', 'sort_order'],
}

/** The properties a row shows: one, or two for Naming rule and Default sort. */
export function getRowProperties(one) {
  return ROW_PROPERTIES[one.key] || [one.key]
}

const KINDS = {
  regular: 'Regular',
  child: 'Table row',
  single: 'Single',
  submittable: 'Submittable',
  tree: 'Tree',
  virtual: 'Virtual',
}
/** link_display_mode's values, as the row names them. */
export const LINK_MODES = {
  Search: 'As you type',
  Select: 'The whole list',
}
/** sort_order's values, as the row names them. */
export const SORT_ORDERS = {
  DESC: 'Newest first',
  ASC: 'Oldest first',
}
// fields every doctype has, by the label people know them by
export const STANDARD_FIELDS = {
  name: 'ID',
  creation: 'Created On',
  modified: 'Last Updated On',
  owner: 'Created By',
  modified_by: 'Last Updated By',
  idx: 'Index',
}

/**
 * A row's value as text, from the page's `settings` and `{ kind, module }`;
 * `getFieldLabel(fieldname)` names a field. An empty value is "Not set".
 */
export function formatSetting(one, page, getFieldLabel) {
  const value = (key) => page.settings?.[key]
  const fieldLabel = (fieldname) =>
    getFieldLabel(fieldname) || __(STANDARD_FIELDS[fieldname] || fieldname)
  const text = {
    check: () => (value(one.key) ? __('On') : __('Off')),
    text: () => (one.key === 'module' ? page.module : value(one.key)),
    link: () => value(one.key),
    kind: () => __(KINDS[page.kind] || page.kind),
    limit: () => (Number(value(one.key)) ? value(one.key) : __('No limit')),
    field: () => value(one.key) && fieldLabel(value(one.key)),
    fields: () =>
      (value(one.key) || '')
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
        .map(fieldLabel)
        .join(', '),
    linkMode: () =>
      value(one.key) && __(LINK_MODES[value(one.key)] || value(one.key)),
    naming: () => joinParts([value('naming_rule'), value('autoname')]),
    sort: () =>
      joinParts([
        value('sort_field') && fieldLabel(value('sort_field')),
        value('sort_order') && __(SORT_ORDERS[value('sort_order')]),
      ]),
  }[one.show]()
  return text || __('Not set')
}

function joinParts(parts) {
  return parts.filter(Boolean).join(' · ')
}

/** The key of the row that shows `property`. */
export function findRowKey(property) {
  const rows = SETTINGS_SECTIONS.flatMap((one) =>
    one.groups.flatMap((group) => group.rows),
  )
  return (
    rows.find((one) => getRowProperties(one).includes(property))?.key ||
    property
  )
}

/** The key of the section that holds row `rowKey`. */
export function findRowSection(rowKey) {
  return (
    SETTINGS_SECTIONS.find((one) =>
      one.groups.some((group) => group.rows.some((row) => row.key === rowKey)),
    )?.key || SETTINGS_SECTIONS[0].key
  )
}

/**
 * The row a refused save is about: the one changed row, else the changed row
 * whose property the message names ("Title field…", "Search field…"), else the
 * first changed row in the page's order.
 */
export function getRefusedRowKey({ keys, message }) {
  const rowKeys = [...new Set(keys.map(findRowKey))]
  if (rowKeys.length === 1) return rowKeys[0]
  const text = message.toLowerCase()
  const named = keys.find((key) =>
    text.includes(key.replace(/_/g, ' ').replace(/s$/, '')),
  )
  if (named) return findRowKey(named)
  const order = SETTINGS_SECTIONS.flatMap((one) =>
    one.groups.flatMap((group) => group.rows.map((row) => row.key)),
  )
  return rowKeys.sort((a, b) => order.indexOf(a) - order.indexOf(b))[0]
}
