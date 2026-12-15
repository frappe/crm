// The DocType page's Settings tab: get_doctype_page's settings in four
// sections, each of groups of one-line rows. A row is `{ key, label, help,
// show }`: `key` is the DocType property (or a made-up key for a row of two),
// `help` the label's tooltip, `show` how its value reads (see formatSetting).
// `fixed` rows never change here; `kinds` limits a row to those doctype kinds.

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
    ),
    row(
      'image_field',
      'Image field',
      'The picture lists, links and the heading show.',
      'field',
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
    ),
    row(
      'search_fields',
      'Search by',
      "A Link field's search matches these fields as well as the ID.",
      'fields',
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
      'Links show',
      'What a Link field shows for a record of this DocType.',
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
      'text',
    ),
    row(
      'default_print_format',
      'Print format',
      'The format Print opens with.',
      'text',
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
      rows: group.rows.filter((one) => !one.kinds || one.kinds.includes(kind)),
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
const LINK_MODES = {
  Name: 'ID',
  Title: 'Title',
  'Title and Name': 'Title and ID',
}
// fields every doctype has, by the label people know them by
const STANDARD_FIELDS = {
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
        value('sort_order') &&
          (value('sort_order') === 'ASC' ? __('Ascending') : __('Descending')),
      ]),
  }[one.show]()
  return text || __('Not set')
}

function joinParts(parts) {
  return parts.filter(Boolean).join(' · ')
}
