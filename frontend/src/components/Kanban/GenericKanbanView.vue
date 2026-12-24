<template>
  <KanbanView
    :modelValue="view.kanban.value"
    :options="options"
    @update="actions.update"
    @loadMore="actions.loadMore"
  >
    <template #title="{ fields: record, titleField }">
      <div class="truncate text-base text-ink-gray-9">
        {{ record[titleField] || record.name }}
      </div>
    </template>
    <template #fields="{ fields: record, fieldName }">
      <GenericCell
        v-if="cardColumn(fieldName)"
        :column="cardColumn(fieldName)"
        :record="record"
        :options="cellOptions"
      />
    </template>
    <template #actions="{ itemName }">
      <div
        class="flex items-center justify-between gap-2 text-sm text-ink-gray-5"
      >
        <span class="truncate">{{ itemName }}</span>
      </div>
    </template>
  </KanbanView>
</template>

<script setup>
import KanbanView from '@/components/Kanban/KanbanView.vue'
import GenericCell from '@/components/ListViews/GenericCell.vue'
import { useGenericKanbanActions } from '@/composables/genericKanbanView'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getLinkTitle } from '@/utils/genericList'

// A generic doctype's Kanban: CRM's KanbanView with the view's columns and cards.
const props = defineProps({
  view: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  // linkTitles, meta and formatters, as GenericCell takes them
  cellOptions: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['create'])

const { doctype, settings } = props.view
const actions = useGenericKanbanActions(props.view)

const options = {
  getRoute: (record) => getDoctypeRoute(doctype, record.name),
  onNewClick: (column) =>
    emit('create', { [settings.columnField]: column.column.name }),
  getColumnLabel: (name) => getColumnLabel(name),
}

function cardColumn(fieldname) {
  const field = props.fields.find((f) => f.fieldname === fieldname)
  if (!field) return fieldname === 'name' ? null : { key: fieldname }
  return { key: fieldname, type: field.fieldtype, options: field.options }
}

function getColumnLabel(name) {
  const field = props.fields.find((f) => f.fieldname === settings.columnField)
  if (field?.fieldtype !== 'Link') return name
  return getLinkTitle(field.options, name, props.cellOptions.linkTitles)
}
</script>
