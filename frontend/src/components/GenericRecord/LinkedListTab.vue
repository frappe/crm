<!-- A record tab listing the records of another doctype that link here, from
     a script tab's `linkedList: { doctype, fieldname }`. -->
<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex items-center justify-between px-5 py-3">
      <p class="text-base font-medium text-ink-gray-8">
        {{ __(doctype) }}
        <span v-if="response.total" class="text-ink-gray-5">
          · {{ response.total }}
        </span>
      </p>
      <Button
        v-if="permissions.create"
        iconLeft="lucide-plus"
        :label="__('Create')"
        @click="create"
      />
    </div>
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
      {{ __('No {0} linked to this record', [__(doctype)]) }}
    </div>
    <component
      :is="createDialog.component"
      v-if="createDialog.show && createDialog.component"
      v-model="createDialog.show"
      v-bind="createDialog.props"
      :defaults="createDialog.defaults"
    />
  </div>
</template>

<script setup>
import GenericListView from '@/components/ListViews/GenericListView.vue'
import { useLinkedListCreate } from '@/data/linkedList'
import { getMeta } from '@/stores/meta'
import { computed, reactive } from 'vue'

const props = defineProps({
  // the doctype listed, and its Link field that points here
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  // this record's name
  value: { type: String, required: true },
  // the page's linked list for this tab, from useLinkedLists
  linkedList: { type: Object, required: true },
})

const linkedList = props.linkedList
const meta = getMeta(props.doctype)

const response = computed(() => linkedList.resource.data || {})
const records = computed(() => response.value.records || [])
const permissions = computed(() => response.value.permissions || {})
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

// the linked doctype's list script `create`, else Quick Entry
const { create, dialog: createDialog } = useLinkedListCreate(props, linkedList)
</script>
