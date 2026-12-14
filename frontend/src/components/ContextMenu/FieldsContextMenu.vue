<!-- The right-click menus of a record's fields and sections, drawn inside the field kit (Details, the side panel). A field's label or row space opens Open {value} (a Link), Copy {label} (with a value) and Edit field…; its value keeps the browser's menu. A section's title or space opens `getSectionGroups`, a table's header row its gear's items, other space `emptyGroups`. Off a record page there is no Edit item. -->
<template>
  <ActionContextMenu :groups="groups">
    <div
      ref="root"
      class="min-w-0 grow"
      @pointerdown.capture="aim.onPointerdown"
      @contextmenu.capture="aim.onContextmenu"
    >
      <slot />
    </div>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import {
  GRID_MENUS,
  editFieldItem,
  getFieldGroups,
  useMenuAim,
  useRecordMenu,
} from '@/components/ContextMenu/recordMenu'
import { getMeta } from '@/stores/meta'
import {
  RecordLinkKey,
  isEmptyValue,
  useFieldDisplay,
} from '@framework/ui/FormLayout'
import { DocKey } from '@framework/ui/fields'
import { toast } from 'frappe-ui'
import { computed, inject, provide, ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The Customize dialog's part an Edit item opens: `Details` or `Side Panel`. */
  part: { type: String, required: true },
  /** The attribute that names a field's row: `fieldname` for `data-fieldname`. */
  fieldAttribute: { type: String, default: 'fieldname' },
  /** Whether the right-click landed on a field's value, which keeps the browser's menu. */
  isOnValue: { type: Function, required: true },
  /** The section a right-click landed in, off any field; null for none. */
  getSection: { type: Function, default: () => null },
  /** A section's menu. */
  getSectionGroups: { type: Function, default: () => [] },
  /** The menu of space in no section. */
  emptyGroups: { type: Array, default: () => [] },
})

const menu = useRecordMenu()
const doc = inject(DocKey)
const recordLink = inject(RecordLinkKey, null)
const display = useFieldDisplay()
const { doctypesMeta } = getMeta(props.doctype)

// a table's gear hands its items to its header row's right-click
const gridMenus = new Map()
provide(GRID_MENUS, gridMenus)

const root = ref(null)
const aim = useMenuAim(getAim)

function getAim(target) {
  if (target.closest('.grid-scroller')) {
    const table = target.closest('[data-fieldtype="Table"]')?.dataset.fieldname
    return target.closest('.grid-scroller > :first-child') ? { table } : {}
  }
  const attribute = `data-${props.fieldAttribute}`
  const row = target.closest(`[${attribute}]`)
  if (row && root.value.contains(row)) {
    const fieldname = row.getAttribute(attribute)
    return props.isOnValue(target, row) ? {} : { fieldname }
  }
  const section = props.getSection(target)
  return section ? { section } : { isEmpty: true }
}

const groups = computed(() => {
  const aimed = aim.aimed.value
  if (!aimed || !menu.isOn()) return []
  if (aimed.table) return gridMenus.get(aimed.table)?.() || []
  if (aimed.fieldname) return getFieldMenu(aimed.fieldname)
  if (aimed.section) return props.getSectionGroups(aimed.section)
  return aimed.isEmpty ? props.emptyGroups : []
})

// fields whose shown value is no text to copy
const NOT_COPIED = ['Table', 'Table MultiSelect', 'HTML', 'Button', 'Image']

function getFieldMenu(fieldname) {
  const field = doctypesMeta[props.doctype]?.fields?.find(
    (f) => f.fieldname === fieldname,
  )
  if (!field) return []
  const label = __(field.label || fieldname)
  const value = doc.value[fieldname]
  const hasValue = !isEmptyValue(value) && !NOT_COPIED.includes(field.fieldtype)
  const shown = hasValue ? display(field, value, { doc: doc.value }) : ''
  return getFieldGroups({
    label,
    shown,
    open: getOpen(field, value),
    copy: () => copy(shown, label),
    editItem: editFieldItem(menu, props.part, fieldname),
  })
}

// a Link's record, where the app has a page for it: as its arrow opens it
function getOpen(field, value) {
  const target =
    field.fieldtype === 'Link'
      ? field.options
      : field.fieldtype === 'Dynamic Link' && doc.value[field.options]
  if (!target || !value || !recordLink?.href(target, value)) return null
  return () => recordLink.open(target, value)
}

async function copy(text, label) {
  await navigator.clipboard.writeText(text)
  toast.success(__('{0} copied', [label]))
}
</script>
