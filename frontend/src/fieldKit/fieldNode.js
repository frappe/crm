import { defaultTransport } from '@framework/ui/FileUpload'
import { mapField } from '@framework/ui/FormLayout'
import { linkGroupsOf, parseLinkFilters } from '@/utils/fieldTransforms'

const CHOICE_FIELDTYPES = ['Select', 'Autocomplete']
const ATTACH_FIELDTYPES = ['Attach', 'Attach Image']

// TODO: drop with the fallback once CRM's frappe pin has the kit's masked fields (frappe/frappe#49474)
const KIT_DRAWS_MASKED = Boolean(
  mapField({ fieldname: 'masked', fieldtype: 'Data', masked: 1 }, {}).masked,
)

/**
 * A CRM field, its layout entry with a script's overrides applied, as the
 * kit's field node. The caller has already decided `read_only` and `reqd`,
 * `depends_on` included. A Link to User becomes CRM's `User` fieldtype, a
 * script's `filters` (kept as `link_filters`) are resolved against `doc` (and a
 * grid row's `parent`), a Link gets the sections `doc` (of `doctype`) gives it,
 * such as a Deal's contact, and an upload is attached to `record`.
 */
export function toFieldNode(
  field,
  { doc = {}, doctype, parent, childMetas = {}, users = [], record },
) {
  const node = mapField(
    { ...field, filters: undefined, link_filters: undefined },
    childMetas,
  )
  Object.assign(node, {
    label: __(field.label || field.fieldname),
    readOnly:
      Boolean(field.read_only || field.masked) ||
      field.fieldtype === 'Read Only',
    reqd: Boolean(field.reqd),
    filters: parseLinkFilters(field.link_filters, { doc, parent }) || undefined,
    groups: linkGroupsOf(field, doc, doctype),
  })
  // the server sent a placeholder such as XXXXXXXX: the field reads it as plain text
  if (field.masked) return maskedNode(node)
  if (CHOICE_FIELDTYPES.includes(field.fieldtype)) setChoices(node, field)
  if (isUserLink(field)) setUserPicker(node, users)
  if (field.fieldtype === 'Dropdown') setDropdown(node, field)
  if (ATTACH_FIELDTYPES.includes(field.fieldtype) && record)
    node.ui = { props: { transport: attachTo(record, field.fieldname) } }
  return node
}

// an older kit formats the placeholder by fieldtype (₹ 0.00, an empty date): draw it as Data, as desk does
function maskedNode(node) {
  if (KIT_DRAWS_MASKED) return node
  return {
    ...node,
    masked: true,
    fieldtype: 'Data',
    options: undefined,
    linkMark: undefined,
    ui: undefined,
  }
}

/** A child doctype's fields as a grid draws them, with the ones the server masks for the user marked. */
export function withMaskedFields(meta) {
  const masked = meta?.masked_fields || []
  if (!masked.length) return meta?.fields
  return meta.fields.map((field) =>
    masked.includes(field.fieldname)
      ? { ...field, masked: 1, read_only: 1 }
      : field,
  )
}

// the meta store's getFields turns a Link to User into `User` in its cached meta
export function isUserLink(field) {
  return ['Link', 'User'].includes(field.fieldtype) && field.options === 'User'
}

/** The child doctypes' fields a Table or Table MultiSelect field needs, from CRM's loaded metas. */
export function childMetasOf(fields, doctypesMeta) {
  const metas = {}
  for (const { fieldtype, options } of fields) {
    if (!fieldtype?.startsWith('Table') || !doctypesMeta[options]) continue
    metas[options] = doctypesMeta[options].fields
  }
  return metas
}

function setChoices(node, field) {
  if (Array.isArray(field.options))
    Object.assign(node, choicesOf(field.options))
}

/** A script's choices, a list of values or of `{ label, value }`, as the kit's `choices` and `options`. */
export function choicesOf(options) {
  const choices = options.map((option) =>
    typeof option === 'object'
      ? { label: String(option.label ?? option.value), value: option.value }
      : { label: String(option), value: option },
  )
  return { choices, options: choices.map((choice) => choice.value).join('\n') }
}

// only CRM's users, as everywhere CRM picks a user; System Users only unless the
// field's own filters say otherwise
function setUserPicker(node, users) {
  node.fieldtype = 'User'
  node.linkMark = { kind: 'image', field: 'user_image' }
  node.filters = {
    name: ['in', users],
    ignore_user_type: 1,
    ...(node.filters || {}),
  }
}

// the file hangs on the record, so whoever reads the record reads the file
function attachTo({ doctype, name }, fieldname) {
  return (file, args, context) =>
    defaultTransport(
      file,
      { ...args, attachTo: { doctype, docname: name, fieldname } },
      context,
    )
}

// a Dropdown's options are its items, with their own save and delete
function setDropdown(node, field) {
  node.options = undefined
  node.ui = {
    props: {
      items: field.options || [],
      validate: field.validate,
      create: field.onCreate,
      itemPlaceholder: field.itemPlaceholder,
    },
  }
}
