<template>
  <KanbanView
    :modelValue="view.kanban.value"
    :options="options"
    @update="actions.update"
    @loadMore="actions.loadMore"
  >
    <template #title="{ fields: record, titleField }">
      <div class="flex h-5 min-w-0 items-center justify-between gap-2">
        <div class="flex min-w-0 flex-1">
          <CardCell :fieldname="titleField" :record="record" />
        </div>
        <GenericCell
          v-if="statusColumn && record[statusColumn.key]"
          class="max-w-[45%] shrink-0"
          :column="statusColumn"
          :record="record"
          :options="cellOptions"
        />
      </div>
    </template>
    <template #fields="{ fields: record, fieldName }">
      <CardCell :fieldname="fieldName" :record="record" />
    </template>
    <template v-if="cardMenu" #menu="{ fields: record }">
      <KanbanCardMenu :doctype="doctype" :name="String(record.name)" />
    </template>
    <template #actions="{ fields: record }">
      <KanbanCardFoot
        :record="record"
        :doctype="doctype"
        :meta="cellOptions.meta"
        :route="getRecordRoute(doctype, record.name)"
        :counts="script.counts"
        :cardActions="script.cardActions"
        :activityTabs="script.activityTabs"
        @created="view.load()"
      />
    </template>
  </KanbanView>
  <!-- a card's right-click menu has a list row's bulk actions, for its record -->
  <ListBulkActions
    ref="bulkActions"
    :modelValue="view.listModel"
    :doctype="doctype"
    :options="bulkActionOptions"
    :scriptActions="scriptBulkActions"
  />
</template>

<script setup>
import KanbanCardFoot from '@/components/Kanban/KanbanCardFoot.vue'
import KanbanCardMenu from '@/components/Kanban/KanbanCardMenu.vue'
import KanbanView from '@/components/Kanban/KanbanView.vue'
import ListBulkActions from '@/components/ListBulkActions.vue'
import GenericCell from '@/components/ListViews/GenericCell.vue'
import ScriptCell from '@/components/ListViews/ScriptCell.vue'
import { useGenericKanbanActions } from '@/composables/genericKanbanView'
import { useRecordRoute } from '@/composables/listRecordRoute'
import { useKanbanScript } from '@/data/listScript'
import { getStandardRecordOpener } from '@/pageFiles/standardPage'
import { copyToClipboard } from '@/utils'
import { layoutBulkActions } from '@/utils/bulkLayout'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { getBulkActionOptions, getLinkTitle } from '@/utils/genericList'
import { getRowContextMenu } from '@/utils/rowContextMenu'
import { getColumnOverride, getRowActionOptions } from '@/utils/pageExtensions'
import {
  getCardColumn,
  getCardStatusColumn,
  getColumnDotColor,
  getColumnStatusColors,
  hasCardFoot,
} from '@/utils/kanbanCard'
import { computed, h, ref } from 'vue'
import { useRouter } from 'vue-router'

// A generic doctype's Kanban: CRM's KanbanView with the view's columns and
// cards. A card draws its cells as the list does, or as its kanban.js says.
const props = defineProps({
  view: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  // linkTitles, meta and formatters, as GenericCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  // each card gets a ⋯ with its record's actions, as the record dialog's ⋯
  cardMenu: { type: Boolean, default: false },
  // the list script's rowActions and bulkActions, for a card's right-click menu
  rowActions: { type: Array, default: () => [] },
  scriptBulkActions: { type: Array, default: () => [] },
  // false: no bulk Edit or Assign To (a list script's bulkEdit)
  bulkEdit: { type: Boolean, default: true },
})

const emit = defineEmits(['create'])

const { doctype, settings } = props.view
const getRecordRoute = useRecordRoute()
const actions = useGenericKanbanActions(props.view)
// the card cells' overrides and the record page's tabs the cards count
const script = useKanbanScript(doctype, props.view.listModel)

const options = {
  getRoute: (record) => getRecordRoute(doctype, record.name),
  get hasFoot() {
    return hasCardFoot(script)
  },
  onNewClick: (column) =>
    emit('create', { [settings.columnField]: column.column.name }),
  newLabel: __('New {0}', [getDoctypeNoun(doctype)]),
  getCardMenu: (record) => getCardMenu(record),
  getColumnLabel: (name) => getColumnLabel(name),
  // shown only: a colour is saved only when the user picks one
  getColumnColor: (column, index) =>
    getColumnDotColor(column, index, columnStatusColors.value),
}

// a board split by a coloured status: its column dots default to those colours
const columnStatusColors = computed(() =>
  getColumnStatusColors(
    props.cellOptions.meta,
    props.cellOptions.statusColors,
    settings.columnField,
  ),
)

// the record page's status dot, for a Link status with colours
const statusColumn = computed(() =>
  getCardStatusColumn(
    props.cellOptions.meta,
    props.cellOptions.statusColors,
    settings.columnField,
  ),
)

const router = useRouter()
const bulkActions = ref(null)
// a board's answer holds the permissions (the list model is a list's); it has no columns to export
const bulkActionOptions = computed(() => ({
  ...getBulkActionOptions(props.view.data.value?.permissions, props.bulkEdit),
  showExport: false,
}))

// a list row's menu for the card's record (utils/rowContextMenu)
function getCardMenu(record) {
  const route = getRecordRoute(doctype, record.name)
  const href = router.resolve(route).href
  return getRowContextMenu({
    rowOptions: getRowActionOptions(props.rowActions, record),
    bulk: layoutBulkActions(
      bulkActions.value?.bulkActions(new Set([record.name]), () => {}),
    ),
    open: () => router.push(route),
    openInNewTab: () => window.open(href, '_blank', 'noopener'),
    openStandard: getStandardRecordOpener(router, doctype, route),
    copyLink: () => copyToClipboard(new URL(href, window.location.origin).href),
  })
}

// a card field as the list's cell, or as kanban.js's columns draw it
function CardCell({ fieldname, record }) {
  const override = getColumnOverride(script.columns, fieldname)
  if (override) {
    return h(ScriptCell, { column: { fieldname }, row: record, override })
  }
  const column = getCardColumn(props.fields, fieldname)
  return h(GenericCell, { column, record, options: props.cellOptions })
}
CardCell.props = ['fieldname', 'record']

function getColumnLabel(name) {
  const field = props.fields.find((f) => f.fieldname === settings.columnField)
  if (field?.fieldtype !== 'Link') return name
  return getLinkTitle(field.options, name, props.cellOptions.linkTitles)
}
</script>
