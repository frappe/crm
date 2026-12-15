// The DocType page's Settings tab: get_doctype_page's settings in groups named
// by what they do, each a list of one-line rows. A row is `{ key, label, desk,
// help, show }`: `key` is the DocType property (or a made-up key for a row of
// two), `label` a statement of what happens, `desk` the name desk gives it (the
// tooltip and the finder match it too), `help` the rest of the tooltip, and
// `show` which control edits it (SettingControl.vue); an `inverted` switch is
// on when the property is off (desk's Hide Copy reads as Duplicate allowed). `many` rows are not for
// a Single or a child table; `kinds` limits a row or group to those doctype
// kinds and `notKinds` hides it for them. `fieldtypes` limits a field picker;
// `target` is a link row's doctype and `placeholder` what its picker says
// while empty; `unit` follows a number. `design` rows and groups show in
// Design mode only (they change desk, or live on the DocType alone); a `list`
// group draws its DocType table (links, actions, states) as one-line rows.

const row = (key, label, desk, help, show = 'check', extra = {}) => ({
  key,
  label,
  desk,
  help,
  show,
  ...extra,
})
const NOT_CHILD = { notKinds: ['child'] }

/** default_view's choices, as desk offers them. */
export const DESK_VIEWS = [
  'List',
  'Report',
  'Kanban',
  'Calendar',
  'Gantt',
  'Image',
  'Tree',
]

/** The groups, `{ key, label, rows }`, in page order. */
export const SETTINGS_GROUPS = [
  group('ids', 'Record IDs', { many: true }, [
    row(
      'naming',
      'Records are named',
      'Naming Rule',
      'How each new record gets its ID.',
      'naming',
    ),
    row(
      'next',
      'The next record gets',
      'Auto Name',
      'What the rule above gives the next record, worked out from the newest record.',
      'next',
    ),
    row(
      'allow_rename',
      'People can rename a record',
      'Allow Rename',
      'Anyone who can edit a record can change its ID.',
    ),
  ]),
  group('shows', 'What a record shows', {}, [
    row(
      'description',
      'Description',
      'Description',
      'One sentence on what a record is.',
      'text',
      { placeholder: 'What one record is' },
    ),
    row(
      'title_field',
      'Title',
      'Title Field',
      'Lists, links and headings show this field instead of the ID.',
      'field',
      { many: true },
    ),
    row(
      'image_field',
      'Picture',
      'Image Field',
      'The picture lists, links and the heading show.',
      'field',
      { many: true, fieldtypes: ['Attach Image'] },
    ),
    row(
      'show_title_field_in_link',
      'Links show the title, not the ID',
      'Show Title in Link Fields',
      'A link to a record of this doctype reads its title.',
      'check',
      { many: true },
    ),
    row(
      'link_display_mode',
      'Link fields load',
      'Link Display Mode',
      'How a link field to this doctype loads its records: as you type, or the whole list at once (for short lists). Needs Combobox fields on in System Settings.',
      'linkMode',
      { many: true },
    ),
    row(
      'show_image_in_link',
      'Link search shows the picture',
      'Show Image in Link Fields',
      "A link field's search shows each record's picture.",
      'check',
      { many: true },
    ),
    row(
      'translated_doctype',
      'Translate record names in links',
      'Translate Link Fields',
      'Link fields show the translated record name.',
      'check',
      { many: true },
    ),
  ]),
  group('creating', 'Creating records', { many: true }, [
    row(
      'quick_entry',
      'New records start in a quick dialog',
      'Quick Entry',
      'New opens the Quick entry layout in a dialog, not the full page.',
    ),
    row(
      'allow_copy',
      'Records can be duplicated',
      'Hide Copy',
      "A record's menu has Duplicate.",
      'check',
      { inverted: true },
    ),
    row(
      'allow_auto_repeat',
      'Records can repeat on a schedule',
      'Allow Auto Repeat',
      'A record can be set to make copies of itself, for example monthly.',
    ),
    row(
      'queue_in_background',
      'Submit and cancel in the background',
      'Queue in Background',
      'Submit and cancel run as background jobs.',
      'check',
      { kinds: ['submittable'] },
    ),
    row(
      'allow_import',
      'Records can be imported',
      'Allow Import',
      'Data Import accepts a spreadsheet of these records.',
    ),
  ]),
  group('history', 'History', {}, [
    row(
      'track_changes',
      'Keep a history of changes',
      'Track Changes',
      "Each save's changes show in the record's activity.",
    ),
    row(
      'track_views',
      'Log who opened a record',
      'Track Views',
      'Each open is noted with the person and the time.',
      'check',
      NOT_CHILD,
    ),
    row(
      'track_seen',
      'Show unread records in bold',
      'Track Seen',
      'A record is bold in lists until the person opens it.',
      'check',
      NOT_CHILD,
    ),
  ]),
  group('files', 'Attachments', NOT_CHILD, [
    row(
      'max_attachments',
      'Most files on a record',
      'Max Attachments',
      'How many files one record can hold. 0 is no limit.',
      'limit',
      { unit: 'files · 0 is no limit' },
    ),
    row(
      'make_attachments_public',
      'New files are public',
      'Make Attachments Public by Default',
      'A new attachment can be opened by anyone with its link.',
    ),
    row(
      'force_private_attachments',
      'Files are always private',
      'Force Private Attachments',
      'Every attachment needs a login to open.',
    ),
    row(
      'protect_attached_files',
      'Lock files of submitted records',
      'Protect Attached Files',
      "A submitted record's files cannot be removed.",
    ),
    row(
      'enable_upload_first_workflow',
      'A record can start from a file',
      'Allow documents to be created from an uploaded file',
      'New can begin by uploading a file.',
    ),
  ]),
  group('lists', 'Lists and search', { many: true }, [
    row(
      'sort',
      'Lists open sorted by',
      'Default Sort Field and Order',
      'The order a list opens in when its view sets none.',
      'sort',
    ),
    row(
      'search_fields',
      'Link search also matches',
      'Search Fields',
      "A link field's search looks in these fields as well as the ID.",
      'fields',
    ),
    row(
      'show_name_in_global_search',
      'Search finds records by ID',
      'Make "name" searchable in Global Search',
      'The command palette finds a record when you type its ID.',
    ),
  ]),
  group('email', 'Email and print', { many: true }, [
    row(
      'email_append_to',
      'Email replies land on the record',
      'Allow document creation via Email',
      'A reply by email is added to the record it answers.',
    ),
    row(
      'subject_field',
      'Email subject is matched to',
      'Subject Field',
      'The field an incoming email matches its subject to.',
      'field',
    ),
    row(
      'sender_field',
      "Sender's address is in",
      'Sender Email Field',
      "The field that holds the sender's email address.",
      'field',
    ),
    row(
      'default_email_template',
      'New emails start from',
      'Default Email Template',
      'The template a new email opens with.',
      'link',
      { target: 'Email Template', placeholder: 'Pick a template' },
    ),
    row(
      'default_print_format',
      'Print opens with',
      'Default Print Format',
      'The format Print opens with.',
      'link',
      { target: 'Print Format', placeholder: 'Pick a print format' },
    ),
  ]),
  group('rows', 'As rows of a table', { kinds: ['child'] }, [
    row(
      'editable_grid',
      'Edit rows in the table',
      'Editable Grid',
      'Rows are edited in place, not in a dialog.',
    ),
    row(
      'grid_page_length',
      'Rows on a page',
      'Grid Page Length',
      'On desk, how many rows a table shows before it pages.',
      'limit',
      { unit: 'rows', design: true },
    ),
    row(
      'rows_threshold_for_grid_search',
      'Show a search box from',
      'Rows Threshold for Grid Search',
      'On desk, a table gets a search box once it has this many rows.',
      'limit',
      { unit: 'rows', design: true },
    ),
    row(
      'allow_bulk_edit',
      'Rows can be edited in a spreadsheet',
      'Allow Bulk Edit',
      'On desk, rows can be downloaded, edited and uploaded.',
      'check',
      { design: true },
    ),
  ]),
  group('desk', 'On desk only', { design: true }, [
    row(
      'default_view',
      'Desk opens it in',
      'Default View',
      'The view desk opens this doctype in. CRM has its own views.',
      'select',
      { many: true, options: DESK_VIEWS, placeholder: 'List' },
    ),
    row(
      'force_re_route_to_default_view',
      'Always open in that view',
      'Force Re-route to Default View',
      'Desk opens that view even when the person last used another.',
      'check',
      { many: true },
    ),
    row(
      'is_calendar_and_gantt',
      'Offer Calendar and Gantt',
      'Is Calendar and Gantt',
      'Desk offers the calendar and Gantt views.',
      'check',
      { many: true },
    ),
    row(
      'show_preview_popup',
      'Preview a record on link hover',
      'Show Preview Popup',
      'On desk, hovering a link to a record shows a preview.',
    ),
    row(
      'hide_toolbar',
      'Hide sidebar, menu and comments',
      'Hide Sidebar, Menu, and Comments',
      'The desk form opens without its sidebar, menu and comments.',
    ),
  ]),
  listGroup('links', 'Connections', 'Links', {
    many: true,
    help: 'The doctypes a record lists as connected, with the field that links them.',
    add: 'Add connection',
  }),
  listGroup('actions', 'Buttons on a record', 'Actions', {
    help: 'Buttons the desk form adds to a record: a server method or a route.',
    add: 'Add button',
  }),
  listGroup('states', 'Status colors', 'States', {
    many: true,
    help: 'The color each status shows in.',
    add: 'Add status color',
  }),
]

// a DocType table shown as rows; `desk` is its name in desk, which the finder matches
function listGroup(key, label, desk, extra) {
  return { key, label, desk, list: key, design: true, ...extra, rows: [] }
}

function group(key, label, extra, rows) {
  return { key, label, ...extra, rows }
}

// a Single and a child table have no list, IDs or email of their own
const fitsKind = (one, kind) =>
  (!one.many || !['single', 'child'].includes(kind)) &&
  (!one.kinds || one.kinds.includes(kind)) &&
  !one.notKinds?.includes(kind)

/**
 * The groups with the rows `kind` has (get_doctype_page's kind). In Design
 * (`design`) the Design-only rows and groups join them; `keys`, the settings
 * the page holds, leaves out a Design row this Frappe does not have.
 */
export function getGroups(kind, { design = false, keys = null } = {}) {
  const fits = (one) =>
    fitsKind(one, kind) &&
    (!one.design || (design && (!keys || one.rows || keys.includes(one.key))))
  return SETTINGS_GROUPS.filter(fits)
    .map((one) => ({ ...one, rows: one.rows.filter(fits) }))
    .filter((one) => one.rows.length || one.list)
}

/** A row's tooltip: what it does, and the name desk gives it. */
export function getRowHelp(one) {
  return `${__(one.help)} ${__('Desk calls it {0}.', [__(one.desk)])}`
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

/** The key of the row that shows `property`. */
export function findRowKey(property) {
  const rows = SETTINGS_GROUPS.flatMap((one) => one.rows)
  return (
    rows.find((one) => getRowProperties(one).includes(property))?.key ||
    property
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
  const order = SETTINGS_GROUPS.flatMap((one) =>
    one.rows.map((each) => each.key),
  )
  return rowKeys.sort((a, b) => order.indexOf(a) - order.indexOf(b))[0]
}

const KIND_FACTS = {
  regular: 'Regular doctype',
  child: 'Child table',
  single: 'Single',
  submittable: 'Submittable doctype',
  tree: 'Tree doctype',
  virtual: 'Virtual doctype',
}

/** The line of facts over the groups: kind, module, app, how many fields. */
export function getFacts(page, fieldCount) {
  return [
    __(KIND_FACTS[page.kind] || page.kind),
    __('Module {0}', [page.module]),
    page.standing === 'custom' ? __('Made on this site') : page.app_title,
    __('{0} fields', [fieldCount]),
  ]
    .filter(Boolean)
    .join(' · ')
}
