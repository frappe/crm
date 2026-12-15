<template>
  <div class="flex items-start justify-between gap-2 px-5 pb-2 pt-3">
    <div class="flex min-w-0 flex-1 flex-col">
      <QuickFilter
        v-model:filters="conditions"
        v-model:fields="quickFilterFields"
        v-model:customizing="customizing"
        :doctype="doctype"
        currentUserOption
        @done="saveQuickFilters"
      />
    </div>
    <div v-if="!customizing" class="flex shrink-0 items-center gap-2">
      <!-- the filters a link brought (Brief, import, linked records) -->
      <Button
        v-if="pageFilter"
        :label="pageFilter.label"
        iconRight="lucide-x"
        :tooltip="__('Show all records')"
        @click="pageFilter.clear"
      />
      <Dropdown v-if="isSplit" :options="splitOptions">
        <Button :label="splitLabel" iconRight="lucide-chevron-down" />
      </Dropdown>
      <!-- the tooltip's trigger takes the ref of what it wraps -->
      <div ref="filterControl" class="contents">
        <ShortcutTooltip
          :label="__('Filter')"
          :combo="getShortcutCombo(SHORTCUTS.filter)"
        >
          <div class="flex">
            <Filter v-model="conditions" :doctype="doctype" currentUserOption />
          </div>
        </ShortcutTooltip>
      </div>
      <!-- Sort and Columns live in More. Their popovers open from an
           invisible copy of each control, placed beside the picked menu row
           (or under More, from the palette) just before it opens. -->
      <div ref="more">
        <Dropdown v-model:open="moreOpen" :options="moreOptions">
          <ShortcutTooltip
            :label="__('More')"
            :combo="getShortcutCombo(SHORTCUTS.moreMenu)"
          >
            <Button icon="lucide-ellipsis" :label="__('More')" />
          </ShortcutTooltip>
        </Dropdown>
        <div
          ref="hiddenControls"
          class="invisible fixed flex"
          :style="anchorStyle"
          aria-hidden="true"
        >
          <div ref="sortControl" class="absolute inset-y-0 right-0 flex">
            <SortBy v-model="sort" :doctype="doctype" />
          </div>
          <div v-if="hasColumns" class="absolute inset-y-0 right-0 flex">
            <ColumnSettings
              ref="columnSettings"
              v-model="columns"
              :doctype="doctype"
              :synthetic="syntheticColumns"
            />
          </div>
        </div>
      </div>
      <KanbanSettings
        v-if="viewType === 'kanban'"
        ref="kanbanSettingsControl"
        class="hidden"
        :modelValue="kanbanSettings"
        :doctype="doctype"
        @update="setKanbanSettings"
      />
    </div>
  </div>
</template>

<script setup>
import KanbanSettings from '@/components/Kanban/KanbanSettings.vue'
import { useGenericKanbanActions } from '@/composables/genericKanbanView'
import { getListControls, loadListControls } from '@/data/listControls'
import { SYNTHETIC_COLUMNS } from '@/utils/columnMenu'
import { createDialog } from '@/utils/dialogs'
import { openDataImport } from '@/composables/dataImportDialog'
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { getDoctypePageItem } from '@/components/DoctypePage/doctypePageEntry'
import { getDoctypeLabel } from '@/utils/doctypeRoutes'
import { getViewSplitFields, withStandardUserFields } from '@/utils/genericList'
import { usersStore } from '@/stores/users'
import { getBreakdownOption } from '@/utils/groupSummary'
import { getBesideRowAnchor, getUnderButtonAnchor } from '@/utils/popoverAnchor'
import {
  getCrmColumns,
  getQuickFilterFields,
  getSettingsColumns,
} from '@/utils/genericListView'
import { ColumnSettings } from '@framework/ui/components/ColumnSettings'
import {
  Filter,
  getDefaultOperator,
  getDefaultValue,
  getFilterableFields,
} from '@framework/ui/components/Filter'
import { QuickFilter } from '@framework/ui/components/QuickFilter'
import { SortBy } from '@framework/ui/components/SortBy'
import { Dropdown, call, toast } from 'frappe-ui'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { computed, h, nextTick, reactive, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'

// One row under the header, as desk v2 draws it: the quick filter, then the
// split field, Filter and More (with Sort and Columns). They edit the view's state.
const props = defineProps({
  view: { type: Object, required: true },
  viewType: { type: String, required: true },
  fields: { type: Array, default: () => [] },
  // the doctype's meta, null while it loads
  meta: { type: Object, default: null },
  permissions: { type: Object, default: () => ({}) },
  // `{ label, clear }` for the filters a link to the page brought, or null
  pageFilter: { type: Object, default: null },
  // the list script's switches as menu items (utils/listSwitches)
  switchOptions: { type: Array, default: () => [] },
})

const emit = defineEmits(['export', 'breakdown'])

// the `.` key opens it too
const moreOpen = ref(false)

const { isManager } = usersStore()
const router = useRouter()
const { doctype, conditions, sort, settings } = props.view
const isKanban = props.viewType === 'kanban'
// Kanban and Group by split the records by a field; a card has no columns
const isSplit = ['kanban', 'group_by'].includes(props.viewType)
const hasColumns = !['kanban', 'cards'].includes(props.viewType)
const { setSettings: setKanbanSettings } = useGenericKanbanActions(props.view)

// columns CRM draws itself, offered beside the meta fields
const syntheticColumns = SYNTHETIC_COLUMNS.map((column) => ({
  ...column,
  label: __(column.label),
}))

const columns = computed({
  get: () => getSettingsColumns(settings.columns || []),
  set: (value) => (settings.columns = getCrmColumns(value, props.fields)),
})

// KanbanSettings edits its model in place before it emits; a copy per change
const kanbanSettings = computed(() =>
  reactive({
    data: {
      column_field: settings.columnField,
      title_field: settings.titleField,
      kanban_fields: settings.cardFields,
    },
  }),
)

const splitFieldname = computed(() =>
  isKanban ? settings.columnField : settings.groupByField,
)

const splitLabel = computed(() => {
  const field = withStandardUserFields(props.fields).find(
    (f) => f.fieldname === splitFieldname.value,
  )
  const label = isKanban ? __('Columns by') : __('Group by')
  return field ? `${label}: ${__(field.label)}` : label
})

const splitOptions = computed(() =>
  getViewSplitFields(props.fields, props.viewType).map((field) => ({
    label: __(field.label),
    onClick: () => props.view.setSplitField(field.fieldname),
  })),
)

// the quick filters a manager saved for every user, from the list's controls
// (the list page loads them); none saved shows the default set
const controls = getListControls(doctype)
// the page hides its header actions while the quick filter is customized
const customizing = defineModel('customizing', {
  type: Boolean,
  default: false,
})
// the set being customized, until Done saves it
const editedQuickFilters = ref(null)
const quickFilterFields = computed({
  get: () =>
    editedQuickFilters.value ??
    getQuickFilterFields(controls.data?.quick_filters, props.meta),
  set: (value) => (editedQuickFilters.value = value),
})

async function saveQuickFilters(fields) {
  const fieldnames = fields.map((field) => field.fieldname)
  try {
    await call('crm.api.lists.set_quick_filters', { doctype, fieldnames })
    controls.setData({ ...controls.data, quick_filters: fieldnames })
    // keeps the saved set for the next visit, offline cache included
    loadListControls(doctype, { refresh: true })
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not save the quick filters'))
  }
  editedQuickFilters.value = null
}

const moreOptions = computed(() => getMoreOptions(besideRow, controlRow))

// the page's right-click menu: Filter and More's items; what they open waits
// for the menu to close, and Sort and Columns open under More, as from the palette
const menuOptions = computed(() => {
  const groups = getMoreOptions(afterMenuRow, afterMenuRow)
  const view = groups.find((group) => group.group === 'view')
  view?.options.unshift({
    label: __('Filter'),
    icon: 'lucide-list-filter',
    shortcut: SHORTCUTS.filter,
    onClick: () => afterMenuCloses(() => openFilter()),
  })
  return groups
})

function getMoreOptions(panelRow, openRow) {
  const groups = [
    { group: 'switches', hideLabel: true, options: props.switchOptions },
    {
      group: 'view',
      hideLabel: true,
      options: getViewOptions(panelRow, openRow),
    },
    { group: 'customize', hideLabel: true, options: customizeOptions.value },
    { group: 'data', hideLabel: true, options: dataOptions.value },
  ]
  return groups.filter((group) => group.options.length)
}

// a row that opens its panel beside the menu, as a submenu would
function besideRow(name, label, icon) {
  return {
    label,
    icon,
    slots: {
      suffix: () =>
        h('span', {
          class: 'lucide-chevron-right ms-auto size-4 text-ink-gray-5',
          'aria-hidden': 'true',
        }),
    },
    onClick: (event) => {
      // the menu stays open while the panel is in use
      event.preventDefault()
      // the picked row is the menu's focused item
      openBeside(name, document.activeElement)
    },
  }
}

function controlRow(name, label, icon) {
  return { label, icon, onClick: () => openControl(name) }
}

// the menu gives the focus back as it closes, which would close a panel opened at once
function afterMenuRow(name, label, icon) {
  return {
    label,
    icon,
    onClick: () => afterMenuCloses(() => openControl(name)),
  }
}

function getViewOptions(panelRow, openRow) {
  return [
    panelRow('sort', __('Sort'), 'lucide-arrow-up-down'),
    isKanban && openRow('kanban', __('Kanban settings'), 'lucide-settings-2'),
    hasColumns && panelRow('columns', __('Columns'), 'lucide-columns-3'),
  ].filter(Boolean)
}

const customizeOptions = computed(() => {
  if (!isManager()) return []
  const options = [
    {
      label: __('Customize Quick Filter'),
      icon: 'lucide-sliders-horizontal',
      onClick: () => (customizing.value = true),
    },
  ]
  if (hasColumns) {
    options.push({
      label: __('Save as default for everyone'),
      icon: 'lucide-users',
      onClick: confirmSaveAsDefault,
    })
  }
  const doctypePage = getDoctypePageItem(doctype, router)
  if (doctypePage) options.push(doctypePage)
  return options
})

function confirmSaveAsDefault() {
  const count = (settings.columns || []).length
  createDialog({
    title: __('Save as default for everyone?'),
    message: __(
      'New users, and users who have not changed the {0} {1}, will see these {2} columns in this order and width. Filters and sort are not saved.',
      [getDoctypeLabel(doctype), viewNoun(), count],
    ),
    size: 'sm',
    actions: [
      {
        label: __('Save'),
        variant: 'solid',
        onClick: ({ close }) => {
          close()
          saveAsDefault()
        },
      },
    ],
  })
}

function viewNoun() {
  return props.viewType === 'group_by' ? __('Group By view') : __('list')
}

async function saveAsDefault() {
  try {
    await call('crm.api.lists.set_default_columns', {
      doctype,
      view_type: props.viewType,
      columns: settings.columns || [],
    })
    toast.success(__('Saved as the default for everyone'))
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not save the default'))
  }
}

const dataOptions = computed(() => {
  const options = []
  if (props.viewType === 'list') {
    options.push(getBreakdownOption(() => emit('breakdown')))
  }
  // a kanban export would have no columns and no page to limit it
  if (props.permissions.export && !isKanban) {
    options.push({
      label: __('Export'),
      icon: 'lucide-download',
      onClick: () => emit('export'),
    })
  }
  if (props.permissions.import) {
    options.push({
      label: __('Import'),
      icon: 'lucide-upload',
      onClick: () => openDataImport(doctype),
    })
  }
  return options
})

const kanbanSettingsControl = useTemplateRef('kanbanSettingsControl')
const filterControl = useTemplateRef('filterControl')
const columnSettings = useTemplateRef('columnSettings')
const sortControl = useTemplateRef('sortControl')
const hiddenControls = useTemplateRef('hiddenControls')

const more = useTemplateRef('more')
const anchorStyle = ref({})

/** Open the 'sort', 'columns' or 'kanban' settings under More, as the palette does. */
function openControl(name) {
  if (name === 'kanban') return kanbanSettingsControl.value?.open()
  const button = more.value?.querySelector('button')
  if (button) {
    anchorStyle.value = getUnderButtonAnchor(
      button.getBoundingClientRect(),
      window.innerWidth,
    )
  }
  nextTick(() => clickControl(name))
}

/** Open a control's panel beside the More menu row that was picked. */
function openBeside(name, target) {
  const row = target?.closest?.('[role="menuitem"]')
  const menu = row?.closest('[role="menu"]')
  if (!row || !menu) return openControl(name)
  anchorStyle.value = getBesideRowAnchor(
    row.getBoundingClientRect(),
    menu.getBoundingClientRect(),
    window.innerWidth,
  )
  nextTick(() => clickControl(name))
}

function clickControl(name) {
  if (name === 'sort') {
    // SortBy has no open(): click its field button, the last of its triggers
    const buttons = sortControl.value?.querySelectorAll('button')
    return buttons?.[buttons.length - 1]?.click()
  }
  if (columnSettings.value?.open) return columnSettings.value.open()
  // frappe before frappe/frappe#49137 has no ColumnSettings open(): click its button
  hiddenControls.value?.querySelector('button[aria-label="Columns"]')?.click()
}

/** Open Filter with a new row for `fieldname`, its value focused; Filter alone for a field it cannot filter. */
async function openFilter(fieldname) {
  const field = getFilterableFields(props.fields, doctype).find(
    (f) => f.fieldname === fieldname,
  )
  if (field) conditions.value = [...conditions.value, getCondition(field)]
  await nextTick()
  filterControl.value?.querySelector('button')?.click()
  if (field) focusNewFilterValue()
}

// as Filter's own Add filter makes it
function getCondition(field) {
  return {
    field,
    fieldname: field.fieldname,
    operator: getDefaultOperator(field.fieldtype),
    value: getDefaultValue(field),
  }
}

// the popover focuses its first field as it opens; the new row's value takes it after
async function focusNewFilterValue() {
  const rows = await waitFor(() =>
    document.querySelector(
      '[role="dialog"] .grid:has(button[aria-label="Remove filter"])',
    ),
  )
  // each row is five cells: Where, field, operator, value, ×
  const value = rows?.children[rows.children.length - 2]
  requestAnimationFrame(() =>
    value?.querySelector('input, textarea, button, [tabindex="0"]')?.focus(),
  )
}

// an element that shows within a few frames, or null
async function waitFor(find, frames = 10) {
  for (let frame = 0; frame < frames; frame++) {
    const found = find()
    if (found) return found
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
  return null
}

// the page's palette offers what the toolbar does; it lists Sort and Columns itself
defineExpose({
  openMore: () => (moreOpen.value = true),
  openControl,
  openFilter,
  quickFilterFields,
  menuOptions,
  moreOptions: computed(() =>
    moreOptions.value
      .filter((group) => group.group !== 'view')
      .flatMap((group) => group.options),
  ),
})
</script>
