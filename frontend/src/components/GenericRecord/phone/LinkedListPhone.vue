<!-- A phone record's linkedList tab: the records that link here as the list page's phone rows, then a quiet row that adds one: New, or a sheet with New and Add existing. With no records, an empty state holds that control as a button. -->
<template>
  <!-- the add control: a quiet row under the records, a button in the empty state -->
  <DefineAddControl>
    <DropdownSheet
      v-if="action === 'menu'"
      :options="addOptions"
      :title="__('Add {0}', [label])"
    >
      <button type="button" :class="addClass">
        <span class="lucide-plus size-4" aria-hidden="true" />
        {{ __('Add {0}', [label]) }}
      </button>
    </DropdownSheet>
    <button
      v-else-if="action"
      type="button"
      :class="addClass"
      @click="action === 'new' ? create() : (showPicker = true)"
    >
      <span
        :class="action === 'new' ? 'lucide-plus' : 'lucide-link'"
        class="size-4"
        aria-hidden="true"
      />
      {{
        action === 'new'
          ? __('New {0}', [label])
          : __('Add existing {0}', [label])
      }}
    </button>
  </DefineAddControl>
  <div
    v-if="!linkedList.resource.data && linkedList.resource.loading"
    class="grid place-items-center py-10"
  >
    <LoadingIndicator class="size-5 text-ink-gray-5" />
  </div>
  <div v-else class="flex flex-1 flex-col pb-10">
    <EmptyState
      v-if="!records.length"
      inline
      :name="plural"
      :title="__('No {0} yet', [plural])"
      :description="__('{0} linked to this record show up here.', [plural])"
      :icon="icon"
    >
      <template v-if="action" #actions><ReuseAddControl /></template>
    </EmptyState>
    <div
      v-else
      class="flex flex-col divide-y divide-outline-gray-1 border-b border-outline-gray-1"
    >
      <!-- a record with no page to open is a plain row -->
      <component
        :is="rowLink(row).to ? RouterLink : 'div'"
        v-for="row in records"
        :key="row.name"
        v-bind="rowLink(row)"
        class="flex min-h-15 items-center gap-3 px-4 py-2.5 hover:bg-surface-gray-1"
      >
        <!-- the link column always names this record, so the line leaves it out -->
        <PhoneListRow
          :row="row"
          :parts="parts"
          :cellOptions="cellOptions"
          :groupByField="fieldname"
        />
      </component>
    </div>
    <button
      v-if="records.length < (response.total || 0)"
      type="button"
      class="flex h-12 items-center justify-center border-b border-outline-gray-1 text-base text-ink-gray-6 hover:bg-surface-gray-1"
      @click="linkedList.loadMore()"
    >
      {{ __('Load more') }}
    </button>
    <ReuseAddControl v-if="records.length" />
  </div>
  <component
    :is="createDialog.component"
    v-if="createDialog.show && createDialog.component"
    v-model="createDialog.show"
    v-bind="createDialog.props"
    :defaults="createDialog.defaults"
  />
  <LinkExistingDialog
    v-if="action === 'menu' || action === 'link'"
    v-model:open="showPicker"
    :doctype="doctype"
    :fieldname="fieldname"
    :value="value"
    :label="label"
    @linked="emit('linked')"
  />
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import LinkExistingDialog from '@/components/GenericRecord/LinkExistingDialog.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import PhoneListRow from '@/components/ListViews/phone/PhoneListRow.vue'
import { useLinkedListCreate } from '@/data/linkedList'
import { getMeta } from '@/stores/meta'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getPhoneRowParts } from '@/utils/genericListPhone'
import { getLinkedListAction } from '@/utils/pageExtensions'
import { createReusableTemplate } from '@vueuse/core'
import { LoadingIndicator } from 'frappe-ui'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'

// the desktop LinkedListTab's props, and LinkedListActions' addExisting
const props = defineProps({
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  label: { type: String, default: '' },
  value: { type: String, required: true },
  addExisting: { type: Boolean, default: false },
  icon: { type: String, default: 'lucide-list' },
  tabLabel: { type: String, default: '' },
  /** The page's linked list for this tab, from useLinkedLists. */
  linkedList: { type: Object, required: true },
})

const emit = defineEmits(['linked'])

const ADD_ROW_CLASS =
  'flex h-12 items-center gap-2 px-4 text-start text-base text-ink-gray-6 hover:bg-surface-gray-1'
// a subtle frappe-ui Button's look
const ADD_BUTTON_CLASS =
  'inline-flex h-8 items-center gap-1.5 rounded-4 bg-surface-gray-2 px-2.5 text-base-medium text-ink-gray-8 active:bg-surface-gray-4'
const [DefineAddControl, ReuseAddControl] = createReusableTemplate()
const addClass = computed(() =>
  records.value.length ? `${ADD_ROW_CLASS} w-full` : ADD_BUTTON_CLASS,
)

const meta = getMeta(props.doctype)
const label = computed(() => __(props.label || props.doctype))
const plural = computed(() =>
  __(props.tabLabel || props.label || props.doctype),
)
const response = computed(() => props.linkedList.resource.data || {})
const records = computed(() => response.value.records || [])
// the link field names this record, so a row titled by it is titled by its name
const parts = computed(() => {
  const rowParts = getPhoneRowParts(
    response.value.columns || [],
    meta.doctypeMeta.value,
  )
  if (rowParts.titleKey !== props.fieldname) return rowParts
  return { ...rowParts, titleKey: 'name' }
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

const action = computed(() =>
  getLinkedListAction(response.value.permissions, props.addExisting),
)

// the linked doctype's list script `create`, else Quick Entry
const { create, dialog: createDialog } = useLinkedListCreate(
  props.doctype,
  props.linkedList,
)

function rowLink(row) {
  const route = getDoctypeRoute(props.doctype, row.name)
  return route ? { to: route } : {}
}

const showPicker = ref(false)
const addOptions = computed(() => [
  { label: __('New {0}', [label.value]), icon: 'lucide-plus', onClick: create },
  {
    label: __('Add existing {0}', [label.value]),
    icon: 'lucide-link',
    onClick: () => (showPicker.value = true),
  },
])
</script>
