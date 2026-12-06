import { mapField } from '@framework/ui/FormLayout'
import { parseLinkFilters } from '@/utils/fieldTransforms'

const CHOICE_FIELDTYPES = ['Select', 'Autocomplete']

/**
 * A CRM field, its layout entry with a script's overrides applied, as the
 * kit's field node. The caller has already decided `read_only` and `reqd`,
 * `depends_on` included. A Link to User becomes CRM's `User` fieldtype, and
 * a script's `filters` (kept as `link_filters`) are resolved against `doc`.
 */
export function toFieldNode(field, { doc = {}, childMetas = {}, users = [] }) {
  const node = mapField(
    { ...field, filters: undefined, link_filters: undefined },
    childMetas,
  )
  Object.assign(node, {
    label: __(field.label || field.fieldname),
    readOnly: Boolean(field.read_only) || field.fieldtype === 'Read Only',
    reqd: Boolean(field.reqd),
    filters: parseLinkFilters(field.link_filters, { doc }) || undefined,
  })
  if (CHOICE_FIELDTYPES.includes(field.fieldtype)) setChoices(node, field)
  if (isUserLink(field)) setUserPicker(node, users)
  if (field.fieldtype === 'Dropdown') setDropdown(node, field)
  return node
}

export function isUserLink(field) {
  return field.fieldtype === 'Link' && field.options === 'User'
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

// a script may set the choices as a list of values or of { label, value }
function setChoices(node, field) {
  if (!Array.isArray(field.options)) return
  node.choices = field.options.map((option) =>
    typeof option === 'object'
      ? { label: String(option.label ?? option.value), value: option.value }
      : { label: String(option), value: option },
  )
  node.options = node.choices.map((choice) => choice.value).join('\n')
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
