<!-- A list page's split view: the rail of records beside one open record.
     The record page draws its title and actions into #split-pane-header. -->
<template>
  <div ref="shell" class="flex min-h-0 flex-1 overflow-hidden">
    <Resizer
      v-slot="{ sidebarWidth }"
      class="flex shrink-0 flex-col border-r border-outline-gray-1"
      side="left"
      :parent="shell"
      :defaultWidth="340"
      :minWidth="280"
      :maxWidth="440"
      storageKey="splitRailWidth"
    >
      <LayoutHeader>
        <!-- contained, so a long record title truncates instead of widening the app header -->
        <header class="flex h-10.5 items-stretch [contain:inline-size]">
          <div
            class="flex shrink-0 items-center justify-between gap-2 border-r border-outline-gray-1 pl-5 pr-3"
            :style="{ width: `${sidebarWidth}px` }"
          >
            <slot name="breadcrumbs" />
            <Button
              v-if="canCreate"
              icon="lucide-plus"
              :label="createLabel"
              :tooltip="createLabel"
              @click="emit('create')"
            />
          </div>
          <div id="split-pane-header" class="min-w-0 flex-1" />
        </header>
      </LayoutHeader>
      <SplitRail
        :name="name"
        :rows="railRows"
        :selected="recordId"
        :getRoute="rowRoute"
        :isDirty="(name) => isDocumentDirty(doctype, name)"
        :loading="!list.data"
        :loadingMore="Boolean(list.loading)"
        :rowCount="list.data?.row_count"
        :totalCount="list.data?.total_count"
        :totalCapped="Boolean(list.data?.total_capped)"
        :avatar="showAvatar"
        @loadMore="emit('loadMore')"
      >
        <template #empty>
          <EmptyState
            inline
            :name="name"
            :icon="icon"
            :title="filtered ? noMatchTitle : emptyTitle"
            :onCreate="filtered || !canCreate ? null : () => emit('create')"
          >
            <template v-if="filtered" #actions>
              <Button
                :label="__('Clear filters')"
                @click="emit('clearFilters')"
              />
            </template>
          </EmptyState>
        </template>
      </SplitRail>
    </Resizer>
    <section
      class="split-record-surface flex min-w-0 flex-1 flex-col overflow-hidden bg-surface-base"
      :aria-label="recordId || selectTitle"
    >
      <slot v-if="recordId" name="record" :recordId="recordId">
        <SplitPaneSkeleton />
      </slot>
      <SplitEmptyPane v-else :title="selectTitle" />
    </section>
  </div>
</template>

<script setup>
import LayoutHeader from '@/components/LayoutHeader.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import Resizer from '@/components/Resizer.vue'
import SplitEmptyPane from '@/components/SplitView/SplitEmptyPane.vue'
import SplitPaneSkeleton from '@/components/SplitView/SplitPaneSkeleton.vue'
import SplitRail from '@/components/SplitView/SplitRail.vue'
import { isDocumentDirty } from '@/data/document'
import { isDialogOpen } from '@/utils/dialogs'
import { isOverlayOpen } from '@/utils/genericListKeys'
import { getAdjacentRow, getSplitKeyAction } from '@/utils/splitKeys'
import { getRailRow } from '@/utils/splitRail'
import { getFullPageRoute, getSplitRoute } from '@/utils/splitView'
import { useEventListener } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  // the page's plural name, such as "Leads"
  name: { type: String, required: true },
  icon: { type: [String, Object], default: 'file-text' },
  // the page's list, as { data: { row_count, total_count }, loading, params },
  // and its rows
  list: { type: Object, required: true },
  rows: { type: Array, required: true },
  /** Formats a deal row's value in its currency. */
  formatValue: { type: Function, default: null },
  /** Shapes a row for the rail, for a page whose rows getRailRow does not know. */
  shapeRow: { type: Function, default: null },
  showAvatar: { type: Boolean, default: true },
  canCreate: { type: Boolean, default: true },
  createLabel: { type: String, required: true },
  emptyTitle: { type: String, required: true },
  // such as "No matching leads", when the filters leave no row
  noMatchTitle: { type: String, required: true },
  selectTitle: { type: String, required: true },
})

const emit = defineEmits(['create', 'loadMore', 'clearFilters'])

const route = useRoute()
const router = useRouter()
const shell = ref(null)

const recordId = computed(() => route.params.recordId || '')

const railRows = computed(() =>
  props.rows.map(
    props.shapeRow ||
      ((row) =>
        getRailRow(props.doctype, row, { formatValue: props.formatValue })),
  ),
)

const filtered = computed(
  () => Object.keys(props.list.params?.filters || {}).length > 0,
)

const rowRoute = (name) =>
  getSplitRoute(props.doctype, name, route.query, route.hash)

const isMac = navigator.userAgent.includes('Mac')

useEventListener(window, 'keydown', (event) => {
  const action = getSplitKeyAction(event, {
    isMac,
    overlayOpen: isDialogOpen() || isOverlayOpen(),
  })
  if (!action) return
  if (action === 'fullPage') return openFullPage(event)
  // the rail keeps the arrows even at its ends, so the page never scrolls
  event.preventDefault()
  const names = railRows.value.map((row) => row.name)
  const name = getAdjacentRow(names, recordId.value, action === 'next' ? 1 : -1)
  // one history entry for a run of key presses, not one per row
  if (name) router.replace(rowRoute(name))
})

function openFullPage(event) {
  if (!recordId.value) return
  event.preventDefault()
  router.push(getFullPageRoute(props.doctype, recordId.value, route))
}
</script>
