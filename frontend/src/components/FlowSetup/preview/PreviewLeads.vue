<template>
  <!-- the Leads page as GenericList draws it, from CRM's own parts -->
  <div class="flex h-full flex-col">
    <SetupPreviewHeader>
      <template #left>
        <ViewBreadcrumbs
          :model-value="VIEW_CRUMB"
          :label="__('Leads')"
          :route="{ name: 'Leads' }"
        />
      </template>
      <template #right>
        <Button
          v-if="isAdmin()"
          :label="__('Open in Desk')"
          icon-left="lucide-external-link"
          tabindex="-1"
        />
        <Button
          variant="solid"
          :label="__('Create')"
          icon-left="lucide-plus"
          tabindex="-1"
        />
      </template>
    </SetupPreviewHeader>

    <!-- GenericListControls: the quick filter, then Filter and More -->
    <div class="flex items-start justify-between gap-2 px-5 pb-2 pt-3">
      <div class="flex min-w-0 flex-1 flex-col">
        <QuickFilterInputs :fields="QUICK_FILTERS" :filters="[]" />
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <!-- the welcome story's team, joining one by one -->
        <div
          v-if="crew"
          data-story="team"
          class="flex items-center -space-x-1.5 rounded-full p-0.5"
          :class="[FLASH, crewGlow && 'bg-surface-amber-2']"
        >
          <Avatar
            v-for="person in crew"
            :key="person.key"
            :label="person.name"
            :image="person.image"
            size="md"
            class="transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
            :class="!person.shown && 'translate-y-1 opacity-0'"
          />
        </div>
        <Button
          :label="__('Filter')"
          icon-left="lucide-list-filter"
          tabindex="-1"
        />
        <Button icon="lucide-ellipsis" :label="__('More')" tabindex="-1" />
      </div>
    </div>

    <div ref="body" class="relative flex min-h-0 flex-1 flex-col">
      <List
        v-model:sort="sort"
        :columns="COLUMNS"
        :rows="records"
        row-key="key"
        gutter="1.25rem"
      >
        <template #cell="{ row, column }">
          <div
            class="flex min-w-0"
            :class="row.item.draft && !applied && 'opacity-60'"
          >
            <PreviewCell
              :item="row.item"
              :index="row.index"
              :column
              :hot
              :planned-faint="plannedFaint"
            />
          </div>
        </template>
        <!-- no leads yet: the column titles stay, with a blank for the List's own "No records" -->
        <template #empty><span /></template>
      </List>
      <!-- the Leads page's empty state as GenericList lays it out, a third of the way down the body; centred in the part of the list on screen, so some of it goes under the window's fade -->
      <div
        v-if="!rows.length"
        class="absolute inset-y-0 start-0 flex"
        :style="{ width: shownWidth }"
      >
        <EmptyState
          name="CRM Lead"
          :icon="emptyState.icon"
          :title="emptyState.title"
          :description="emptyState.description"
          :docs-link="emptyState.docsLink"
          import-doctype="CRM Lead"
          :on-create="() => {}"
        />
      </div>
      <GenericListFooter
        v-if="rows.length"
        class="px-5"
        :row-count="rows.length"
        :total-count="rows.length"
        has-counts
      />

      <!-- a still of the open "Assign to" menu, drawn as frappe-ui's menus are -->
      <Transition v-bind="MENU_IN">
        <div
          v-if="team"
          class="absolute start-[7.5rem] top-10 z-10 w-60 divide-y divide-outline-elevation-2 rounded-6 bg-surface-elevation-2 shadow-2xl ring-1 ring-black ring-opacity-5"
        >
          <div class="flex flex-col gap-px p-1.5">
            <div
              class="flex h-7 items-center px-2 text-sm font-medium leading-tighter text-ink-gray-4"
            >
              {{ __('Assign to') }}
            </div>
            <TransitionGroup v-bind="ROW_FADE">
              <ItemListRow
                v-for="person in team"
                :key="person.key"
                :class="[
                  FLASH,
                  person.invited && hot === 'team' && 'bg-surface-amber-2',
                ]"
              >
                <template #prefix>
                  <Avatar
                    :label="person.name"
                    :image="person.image"
                    size="sm"
                  />
                </template>
                <span class="block truncate">{{ person.name }}</span>
                <template v-if="person.invited" #suffix>
                  <Badge :label="__('Invited')" />
                </template>
              </ItemListRow>
            </TransitionGroup>
          </div>
        </div>
      </Transition>
    </div>
  </div>
</template>

<script setup>
import PreviewCell from './PreviewCell.vue'
import {
  getLeadsEmptyState,
  getListColumns,
  getQuickFilterFields,
} from './previewList'
import SetupPreviewHeader from '@/components/Setup/SetupPreviewHeader.vue'
import ListIcon from '@/components/Icons/ListIcon.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import GenericListFooter from '@/components/ListViews/GenericListFooter.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { usersStore } from '@/stores/users'
import leadList from '@pages/doctypes/crm_lead/list.js'
import QuickFilterInputs from '@framework/ui/components/QuickFilter/QuickFilterInputs.vue'
import { List } from '@framework/ui/experimental/List'
import { Avatar, Badge, Button, ItemListRow } from 'frappe-ui'
import { useEventListener } from '@vueuse/core'
import { computed, markRaw, nextTick, onMounted, ref, watch } from 'vue'

const props = defineProps({
  rows: { type: Array, required: true },
  /** People for the open "Assign to" menu; none hides it. */
  team: { type: Array, default: null },
  /** Owners the rule would give show faint while the rule is a draft. */
  plannedFaint: { type: Boolean, default: false },
  /** The welcome story's team avatars in the header: { key, name, image, shown }. */
  crew: { type: Array, default: null },
  /** The team avatars just changed: they glow a moment. */
  crewGlow: { type: Boolean, default: false },
  /** Flow's save is in: draft rows show as saved. */
  applied: { type: Boolean, default: false },
  /** The part Flow just changed glows: rows, owners or team. */
  hot: { type: String, default: '' },
})

const { isAdmin } = usersStore()

// the view crumb of the standard List view; it has no menu in the preview
const VIEW_CRUMB = {
  viewsDropdownOptions: [],
  currentView: { label: __('List'), icon: markRaw(ListIcon) },
}
const COLUMNS = getListColumns()
const QUICK_FILTERS = getQuickFilterFields()
const emptyState = getLeadsEmptyState(leadList)
// bound, so the headers draw as the real list's sortable ones
const sort = ref([])

/*
 * How much of the list is on screen, in its own pixels: the app is laid out
 * wider than the window and runs off the screen's far edge.
 */
const body = ref(null)
const shownWidth = ref('100%')
function measureShownWidth() {
  const element = body.value
  if (props.rows.length || !element?.offsetWidth) return
  const box = element.getBoundingClientRect()
  const scale = box.width / element.offsetWidth
  const rtl = getComputedStyle(element).direction === 'rtl'
  const shown = rtl
    ? box.right
    : document.documentElement.clientWidth - box.left
  shownWidth.value = `${Math.min(element.offsetWidth, shown / scale)}px`
}
onMounted(measureShownWidth)
watch(
  () => props.rows.length,
  () => nextTick(measureShownWidth),
)
useEventListener(window, 'resize', measureShownWidth)
// the window zooms and slides with CSS transitions: measure where it stops
useEventListener(document, 'transitionend', measureShownWidth)

const records = computed(() =>
  props.rows.map((item, index) => ({ key: item.key, item, index })),
)

// what just changed glows a moment
const FLASH = 'transition-colors duration-300 motion-reduce:transition-none'

// a person invited joins the menu
const ROW_FADE = {
  enterActiveClass:
    'transition duration-500 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
  enterFromClass: 'opacity-0 -translate-y-2',
  leaveActiveClass: 'hidden',
}
const MENU_IN = {
  enterActiveClass:
    'transition duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
  enterFromClass: 'opacity-0 -translate-y-1',
  leaveActiveClass: 'transition duration-150 motion-reduce:transition-none',
  leaveToClass: 'opacity-0',
}
</script>
