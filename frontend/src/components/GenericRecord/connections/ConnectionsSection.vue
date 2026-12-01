<!-- The side panel's Connections: one row per doctype with records linked to this record, and a
     + that creates one of any doctype that can link here. Hidden when there is neither. -->
<template>
  <section
    v-if="!isLoaded || rows.length || createOptions.length"
    class="border-b"
    :class="{ 'pb-2.5': isOpen }"
  >
    <div
      class="sticky top-0 z-[1] flex h-[42px] cursor-pointer select-none items-center bg-surface-base px-4"
      @click="isOpen = !isOpen"
    >
      <button
        type="button"
        class="-mx-1.5 flex min-w-0 items-center gap-1.5 rounded-4 px-1.5 py-1 text-base font-semibold text-ink-gray-8 focus-visible:bg-surface-gray-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-outline-gray-3"
        :aria-expanded="isOpen"
        @click.stop="isOpen = !isOpen"
      >
        <span class="truncate">{{ __('Connections') }}</span>
        <span v-if="total" class="text-sm font-normal text-ink-gray-5">
          {{ total }}
        </span>
        <span
          class="size-4 shrink-0 text-ink-gray-5"
          :class="isOpen ? 'lucide-chevron-up' : 'lucide-chevron-down'"
          aria-hidden="true"
        />
      </button>
      <div v-if="isLoaded && createOptions.length" class="ml-auto" @click.stop>
        <ConnectionsAddMenu :createOptions="createOptions" @pick="create" />
      </div>
    </div>
    <div v-show="isOpen" class="flex flex-col px-2">
      <template v-if="isLoaded">
        <ConnectionRow
          v-for="row in rows"
          :key="row.doctype"
          :row="row"
          :recordTitle="title"
          :open="openDoctype === row.doctype"
          @update:open="(open) => setOpen(row.doctype, open)"
          @viewAll="viewAll(row)"
        />
        <p v-if="!rows.length" class="px-2 py-1 text-base text-ink-gray-5">
          {{ __('No connections yet') }}
        </p>
      </template>
      <div
        v-for="width in SKELETON_WIDTHS"
        v-else
        :key="width"
        class="flex h-9 items-center gap-2.5 px-2"
      >
        <Skeleton class="h-2.5 rounded-1" :style="{ width: `${width}px` }" />
        <span class="flex-1" />
        <Skeleton class="h-2.5 w-4 rounded-1" />
      </div>
    </div>
    <template v-for="(dialog, index) in dialogs" :key="index">
      <component
        :is="dialog.component"
        v-if="dialog.show && dialog.component"
        v-model="dialog.show"
        v-bind="dialog.props"
        :defaults="dialog.defaults"
      />
    </template>
  </section>
</template>

<script setup>
import ConnectionRow from '@/components/GenericRecord/connections/ConnectionRow.vue'
import ConnectionsAddMenu from '@/components/GenericRecord/connections/ConnectionsAddMenu.vue'
import { useConnectionCreate } from '@/data/connections'
import {
  getConnectionRows,
  getCreateOptions,
  getNewRecordValues,
  getViewAllQuery,
} from '@/utils/connections'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Skeleton, createResource } from 'frappe-ui'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  title: { type: String, required: true },
  /** The linked records, groupConnections's; null while they load. */
  groups: { type: Array, default: null },
  /** Doctypes the page already lists in a linkedList tab or section, left out of the +. */
  hiddenDoctypes: { type: Array, default: () => [] },
})

const emit = defineEmits(['changed'])

const SKELETON_WIDTHS = [96, 120, 80, 104]

const linkingDoctypes = createResource({
  url: 'crm.api.record.get_linking_doctypes',
  method: 'GET',
  params: { doctype: props.doctype, name: props.name },
  cache: ['LinkingDoctypes', props.doctype],
  auto: true,
})
// a failed load leaves the rows of the linked records
const links = computed(
  () => linkingDoctypes.data || (linkingDoctypes.error ? [] : null),
)

const isLoaded = computed(() => Boolean(props.groups && links.value))
const rows = computed(() =>
  isLoaded.value ? getConnectionRows(props.groups, links.value) : [],
)
const createOptions = computed(() =>
  isLoaded.value
    ? getCreateOptions(links.value, getDoctypeRoute, props.hiddenDoctypes)
    : [],
)
const total = computed(() =>
  rows.value.reduce((sum, row) => sum + row.records.length, 0),
)

const isOpen = ref(true)
const openDoctype = ref(null)

function setOpen(doctype, open) {
  if (open) openDoctype.value = doctype
  else if (openDoctype.value === doctype) openDoctype.value = null
}

const { create: createRecord, dialogs } = useConnectionCreate(() =>
  emit('changed'),
)

function create(doctype) {
  const { link } = createOptions.value.find((o) => o.doctype === doctype)
  createRecord(doctype, getNewRecordValues(link, props.doctype, props.name))
}

const router = useRouter()

function viewAll(row) {
  const route = getDoctypeRoute(row.doctype)
  const isBuiltInList = Boolean(route.name)
  const record = {
    doctype: props.doctype,
    name: props.name,
    title: props.title,
  }
  const query = getViewAllQuery(row, record, isBuiltInList)
  router.push({ ...route, query: { ...route.query, ...query } })
}
</script>
