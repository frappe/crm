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
</template>

<script setup>
import KanbanCardFoot from '@/components/Kanban/KanbanCardFoot.vue'
import KanbanCardMenu from '@/components/Kanban/KanbanCardMenu.vue'
import KanbanView from '@/components/Kanban/KanbanView.vue'
import GenericCell from '@/components/ListViews/GenericCell.vue'
import ScriptCell from '@/components/ListViews/ScriptCell.vue'
import { useGenericKanbanActions } from '@/composables/genericKanbanView'
import { useRecordRoute } from '@/composables/listRecordRoute'
import { useKanbanScript } from '@/data/listScript'
import { getLinkTitle } from '@/utils/genericList'
import { getColumnOverride } from '@/utils/pageExtensions'
import {
  getCardColumn,
  getCardStatusColumn,
  getColumnDotColor,
  getColumnStatusColors,
  hasCardFoot,
} from '@/utils/kanbanCard'
import { computed, h } from 'vue'

// A generic doctype's Kanban: CRM's KanbanView with the view's columns and
// cards. A card draws its cells as the list does, or as its kanban.js says.
const props = defineProps({
  view: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  // linkTitles, meta and formatters, as GenericCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  // each card gets a ⋯ with its record's actions, as the record dialog's ⋯
  cardMenu: { type: Boolean, default: false },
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
