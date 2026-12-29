<!-- A record tab listing the records of another doctype that link here, from
     a script tab's `linkedList: { doctype, fieldname }`. Its New and Add
     existing sit in the page header (LinkedListActions) while it is open,
     and in its empty state. -->
<template>
  <!-- the list sits a step below the tabs, as the list page sits below its controls;
       empty, it pads as Attachments does, so the empty state stays put across tabs -->
  <div
    class="flex min-h-0 flex-1 flex-col"
    :class="records.length ? 'pt-3' : 'pb-5'"
  >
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
    <EmptyState
      v-else-if="!linkedList.resource.loading"
      inline
      :name="plural"
      :title="__('No {0} yet', [plural])"
      :description="__('{0} linked to this record show up here.', [plural])"
      :icon="icon"
    >
      <template #actions>
        <LinkedListActions
          :doctype="doctype"
          :fieldname="fieldname"
          :value="value"
          :label="label"
          :addExisting="addExisting"
          :linkedList="linkedList"
          @linked="linkedList.resource.reload()"
        />
      </template>
    </EmptyState>
  </div>
</template>

<script setup>
import LinkedListActions from '@/components/GenericRecord/LinkedListActions.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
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
  // offer to point a record that exists at this one
  addExisting: { type: Boolean, default: false },
  icon: { type: String, default: 'lucide-list' },
  // the tab's own name, which reads as the plural: Deals
  tabLabel: { type: String, default: '' },
  // the page's linked list for this tab, from useLinkedLists
  linkedList: { type: Object, required: true },
})

const linkedList = props.linkedList
const meta = getMeta(props.doctype)
const plural = computed(() =>
  __(props.tabLabel || props.label || props.doctype),
)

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
