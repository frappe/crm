<!-- The control row at phone width: the view switcher, then Filter, Sort and Columns (or "By <field>", where a Kanban also picks its column total), each with its own sheet; a Summary view puts its own controls after Filter. -->
<template>
  <div
    class="flex h-11 shrink-0 items-center gap-0.5 border-b border-outline-gray-1 pe-1 ps-2"
  >
    <div class="min-w-0 flex-1">
      <DropdownSheet :options="menu.viewsDropdownOptions" :title="__('Views')">
        <Button
          size="sm"
          variant="ghost"
          class="max-w-full"
          :label="menu.currentView.label"
          iconRight="lucide-chevron-down"
        >
          <template #prefix>
            <Icon :icon="menu.currentView.icon" class="size-4 shrink-0" />
          </template>
          <template v-if="menu.modified" #suffix>
            <span
              class="size-1.5 shrink-0 rounded-full bg-surface-gray-7"
              :aria-label="__('Unsaved changes')"
            />
            <span class="lucide-chevron-down size-4" aria-hidden="true" />
          </template>
        </Button>
      </DropdownSheet>
    </div>
    <Button
      size="sm"
      :variant="conditions.length ? 'subtle' : 'ghost'"
      iconLeft="lucide-list-filter"
      :label="filterLabel"
      @click="sheet = 'filter'"
    />
    <slot v-if="isSummary" />
    <template v-else>
      <Button
        size="sm"
        variant="ghost"
        iconLeft="lucide-arrow-down-wide-narrow"
        :label="__('Sort')"
        @click="sheet = 'sort'"
      />
      <DropdownSheet
        v-if="viewType !== 'list'"
        :options="splitOptions"
        :title="isKanban ? __('Kanban columns') : __('Group by')"
      >
        <Button
          size="sm"
          variant="ghost"
          class="max-w-[8.5rem]"
          :label="splitLabel"
        />
      </DropdownSheet>
      <Button
        v-else
        size="sm"
        variant="ghost"
        iconLeft="lucide-columns-3"
        :label="__('Columns')"
        @click="sheet = 'columns'"
      />
    </template>
  </div>
  <PhoneFilterSheet
    v-model:conditions="conditions"
    :open="sheet === 'filter'"
    :doctype="doctype"
    :fields="fields"
    @update:open="close"
  />
  <PhoneSortSheet
    v-model:sort="sort"
    :open="sheet === 'sort'"
    :fields="fields"
    @update:open="close"
  />
  <PhoneColumnsSheet
    v-model:columns="columns"
    :open="sheet === 'columns'"
    :fields="fields"
    :meta="meta"
    @update:open="close"
  />
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import Icon from '@/components/Icon.vue'
import PhoneColumnsSheet from '@/components/ListViews/phone/PhoneColumnsSheet.vue'
import PhoneFilterSheet from '@/components/ListViews/phone/PhoneFilterSheet.vue'
import PhoneSortSheet from '@/components/ListViews/phone/PhoneSortSheet.vue'
import { getSplitFields } from '@/utils/genericList'
import { getCrmColumns } from '@/utils/genericListView'
import {
  getColumnTotalOptions,
  getPickedColumnTotal,
} from '@/utils/kanbanColumnTotal'
import { computed, ref } from 'vue'

const props = defineProps({
  view: { type: Object, required: true },
  viewType: { type: String, required: true },
  // the view crumb's menu: the view types and saved views
  menu: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  meta: { type: Object, default: null },
})

const { doctype, conditions, sort, settings } = props.view
const isKanban = props.viewType === 'kanban'
const isSummary = props.viewType === 'summary'
const sheet = ref('')

const columns = computed({
  get: () => settings.columns || [],
  set: (value) => (settings.columns = getCrmColumns(value, props.fields)),
})

const filterLabel = computed(() =>
  conditions.value.length
    ? __('Filter · {0}', [conditions.value.length])
    : __('Filter'),
)

const splitFieldname = computed(() =>
  isKanban ? settings.columnField : settings.groupByField,
)

const splitLabel = computed(() => {
  const field = props.fields.find((f) => f.fieldname === splitFieldname.value)
  return field ? __('By {0}', [__(field.label)]) : __('By field')
})

const splitFieldOptions = computed(() =>
  getSplitFields(props.fields).map((field) => ({
    label: __(field.label),
    selected: field.fieldname === splitFieldname.value,
    onClick: () => props.view.setSplitField(field.fieldname),
  })),
)

// a Kanban's sheet also picks what each column totals
const splitOptions = computed(() => {
  if (!isKanban) return splitFieldOptions.value
  const total = settings.columnTotal?.fieldname || ''
  const totalOptions = getColumnTotalOptions(props.fields).map((option) => ({
    label: option.label,
    selected: option.value === total,
    onClick: () => (settings.columnTotal = getPickedColumnTotal(option.value)),
  }))
  return [
    { group: __('Columns by'), options: splitFieldOptions.value },
    { group: __('Column total'), options: totalOptions },
  ]
})

function close(isOpen) {
  if (!isOpen) sheet.value = ''
}
</script>
