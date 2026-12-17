import { choicesOf } from './fieldNode'

// a script's field properties the kit sets once, when it builds a node
const META_PROPERTIES = [
  'label',
  'placeholder',
  'description',
  'precision',
  'filters',
  'fieldtype',
]

/** A script's `table.column` properties as the kit's column patches, by column. */
export function scriptColumnPatches(overrides = {}, table) {
  const patches = new Map()
  for (const [key, properties] of Object.entries(overrides || {})) {
    if (key.includes(':') || !key.startsWith(`${table}.`)) continue
    patches.set(key.slice(table.length + 1), toFieldPatch(properties))
  }
  return patches
}

/** A script's field properties as the kit's `FieldPatch`. */
export function toFieldPatch(properties = {}) {
  const meta = {}
  for (const key of META_PROPERTIES) {
    if (properties[key] !== undefined) meta[key] = properties[key]
  }
  if (meta.label) meta.label = __(meta.label)
  if (Array.isArray(properties.options))
    Object.assign(meta, choicesOf(properties.options))
  else if (properties.options !== undefined) meta.options = properties.options
  const override = {}
  if (properties.hidden !== undefined)
    override.hidden = Boolean(properties.hidden)
  if (properties.read_only !== undefined)
    override.readOnly = Boolean(properties.read_only)
  if (properties.reqd !== undefined) override.reqd = Boolean(properties.reqd)
  return { meta, override }
}
