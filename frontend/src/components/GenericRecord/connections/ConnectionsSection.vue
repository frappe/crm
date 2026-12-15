<!-- The side panel's Connections: one row per doctype that links to this record, or that the
     user can create linked to it. RecordPage shows it only once records link here. -->
<template>
  <!-- a right-click on the title or space: Collapse / Expand, Arrange page; a row has its own -->
  <ActionContextMenu :groups="menuGroups">
    <section
      class="-mx-4 -my-3 min-w-0 grow border-b"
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
          <span v-if="isLoaded" class="text-sm font-normal text-ink-gray-5">
            {{ total }}
          </span>
          <span
            class="size-4 shrink-0 text-ink-gray-5"
            :class="isOpen ? 'lucide-chevron-up' : 'lucide-chevron-down'"
            aria-hidden="true"
          />
        </button>
      </div>
      <div v-show="isOpen" class="flex flex-col px-2">
        <template v-if="isLoaded">
          <ConnectionRow
            v-for="row in shown.rows"
            :key="row.doctype"
            :row="row"
            :recordTitle="title"
            :open="openDoctype === row.doctype"
            @update:open="(open) => setOpen(row.doctype, open)"
            @create="create(row)"
            @viewAll="viewAll(row)"
            @countAll="countAll(row)"
          />
          <button
            v-if="shown.hiddenCount"
            type="button"
            class="flex h-8 items-center self-start rounded-4 px-2 text-sm text-ink-gray-5 hover:text-ink-gray-8 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-outline-gray-3"
            :aria-expanded="showAll"
            @click="showAll = !showAll"
          >
            {{
              showAll
                ? __('Show less')
                : __('Show {0} more', [shown.hiddenCount])
            }}
          </button>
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
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import {
  getSectionGroups,
  useRecordMenu,
} from '@/components/ContextMenu/recordMenu'
import ConnectionRow from '@/components/GenericRecord/connections/ConnectionRow.vue'
import { useConnectionCreate } from '@/data/connections'
import {
  getConnectionRows,
  getNewRecordValues,
  getShownRows,
  getConnectedCount,
  getViewAllQuery,
  withExactCount,
} from '@/utils/connections'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Skeleton, createResource, frappeRequest } from 'frappe-ui'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

// a panel section gets the record's doc and section too; it reads only these
defineOptions({ inheritAttrs: false })

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  title: { type: String, required: true },
  /** The linked records, groupConnections's; null while they load. */
  groups: { type: Array, default: null },
  /** Doctypes a linkedList tab or section already lists; left out. */
  hiddenDoctypes: { type: Array, default: () => [] },
})

const emit = defineEmits(['changed'])

const SKELETON_WIDTHS = [96, 120, 80, 104]

const linkingDoctypes = createResource({
  url: 'crm.api.record.ui.get_linking_doctypes',
  method: 'GET',
  params: { doctype: props.doctype, name: props.name },
  cache: ['LinkingDoctypes', props.doctype],
  auto: true,
})
// a failed load leaves the rows of the linked records
const links = computed(
  () => linkingDoctypes.data || (linkingDoctypes.error ? [] : null),
)

// exact counts fetched for capped rows, by doctype; they stand until the records reload
const exactCounts = ref({})
watch(
  () => props.groups,
  () => (exactCounts.value = {}),
)

const isLoaded = computed(() => Boolean(props.groups && links.value))
const rows = computed(() =>
  isLoaded.value
    ? getConnectionRows(
        props.groups,
        links.value,
        getDoctypeRoute,
        props.hiddenDoctypes,
      ).map((row) => withExactCount(row, exactCounts.value))
    : [],
)

async function countAll(row) {
  const count = await frappeRequest({
    url: '/api/method/crm.api.record.ui.get_connection_count',
    method: 'GET',
    params: {
      doctype: props.doctype,
      name: props.name,
      linking_doctype: row.doctype,
    },
  })
  exactCounts.value = { ...exactCounts.value, [row.doctype]: count }
}
const showAll = ref(false)
const shown = computed(() => getShownRows(rows.value, showAll.value))
const total = computed(() => getConnectedCount(rows.value))

const isOpen = ref(true)
const openDoctype = ref(null)

function setOpen(doctype, open) {
  if (open) openDoctype.value = doctype
  else if (openDoctype.value === doctype) openDoctype.value = null
}

const { create: createRecord, dialogs } = useConnectionCreate(() =>
  emit('changed'),
)

function create(row) {
  const values = getNewRecordValues(row.link, props.doctype, props.name)
  createRecord(row.doctype, values)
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

const menu = useRecordMenu()
const menuGroups = computed(() =>
  menu.isOn()
    ? getSectionGroups({
        isOpen: isOpen.value,
        toggle: () => (isOpen.value = !isOpen.value),
        arrangeItem: menu.arrangeItem(),
      })
    : [],
)
</script>
