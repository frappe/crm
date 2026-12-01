<!-- A record tab listing the records of another doctype that link here, from
     a script tab's `linkedList: { doctype, fieldname }`. Its New and Add
     existing sit in the page header (LinkedListActions) while it is open. -->
<template>
  <!-- the list sits a step below the tabs, as the list page sits below its controls -->
  <div class="flex min-h-0 flex-1 flex-col pt-3">
    <GenericListView
      v-if="records.length"
      :doctype="doctype"
      :list="listModel"
      :columns="response.columns || []"
      :rows="records"
      :loading="linkedList.resource.loading"
      :cellOptions="cellOptions"
      :rowCount="records.length"
      :totalCount="response.total || 0"
      @loadMore="linkedList.loadMore"
    />
    <div
      v-else-if="!linkedList.resource.loading"
      class="flex flex-1 flex-col items-center justify-center gap-2 text-base text-ink-gray-5"
    >
      {{ __('No {0} linked to this record', [__(label || doctype)]) }}
    </div>
  </div>
</template>

<script setup>
import GenericListView from '@/components/ListViews/GenericListView.vue'
import { getMeta } from '@/stores/meta'
import { computed, reactive } from 'vue'

const props = defineProps({
  // the doctype listed, and its Link field that points here
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  // what one record is called; the doctype by default
  label: { type: String, default: '' },
  // this record's name
  value: { type: String, required: true },
  // the page's linked list for this tab, from useLinkedLists
  linkedList: { type: Object, required: true },
})

const linkedList = props.linkedList
const meta = getMeta(props.doctype)

const response = computed(() => linkedList.resource.data || {})
const records = computed(() => response.value.records || [])
const listModel = reactive({
  data: computed(() => linkedList.resource.data),
  reload: () => linkedList.resource.reload(),
})

const cellOptions = computed(() => ({
  linkTitles: response.value.link_titles || {},
  meta: meta.doctypeMeta.value,
  formatters: {
    Currency: meta.getFormattedCurrency,
    Float: meta.getFormattedFloat,
    Percent: meta.getFormattedPercent,
  },
}))
</script>
