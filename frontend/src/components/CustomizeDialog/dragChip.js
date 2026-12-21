import { BLOCK_ICONS, sectionLabel } from './editorMenus'
import { typeIcon, typeName } from './fieldTypes'

/**
 * What the hand holds while an item of the Customize dialog drags: one line
 * of icon, name and a quiet note, as `data-chip-*` attributes on the item,
 * which useSortDrag draws beside the pointer. Bind with `v-bind`.
 */
export function chipAttributes({ label, icon = '', note = '' }) {
  return {
    'data-chip-label': label,
    'data-chip-icon': icon || undefined,
    'data-chip-note': note || undefined,
  }
}

export const fieldChip = (field) =>
  chipAttributes({
    label: field.label || field.fieldname,
    icon: typeIcon(typeName(field)),
  })

/** A type from the panel's New field group. */
export const newFieldChip = (type) =>
  chipAttributes({
    label: __(type),
    icon: typeIcon(type),
    note: __('New field'),
  })

export const sectionChip = (section) =>
  chipAttributes({
    label: sectionLabel(section),
    icon: section.block ? BLOCK_ICONS[section.name] : 'lucide-layout-panel-top',
    note: section.block
      ? __('Built-in')
      : countFields(section.columns.flatMap((column) => column.fields)),
  })

export const columnChip = (column) =>
  chipAttributes({
    label: column.label || __('Column'),
    icon: 'lucide-columns-3',
    note: countFields(column.fields),
  })

export const tabChip = (label) => chipAttributes({ label })

function countFields(fieldnames) {
  return fieldnames.length === 1
    ? __('1 field')
    : __('{0} fields', [fieldnames.length])
}
