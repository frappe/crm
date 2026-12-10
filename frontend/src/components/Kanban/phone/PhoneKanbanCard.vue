<!-- A kanban card at phone width: the title and status, one line of card fields, then the counts, time, "+" and Move to.
     With `cardMenu`, Move to sits in the ⋯ at the top right, after the record's actions. -->
<template>
  <div
    class="relative flex flex-col rounded-6 border border-outline-gray-1 bg-surface-base px-3 pb-2 pt-2.5 text-base shadow-sm"
  >
    <RouterLink
      :to="route"
      class="flex flex-col gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
      draggable="false"
    >
      <div
        class="flex min-w-0 items-center justify-between gap-2"
        :class="{ 'pr-7': cardMenu }"
      >
        <div class="flex min-w-0 flex-1">
          <GenericCell
            :column="getCardColumn(meta?.fields, titleField || 'name')"
            :record="record"
            :options="cellOptions"
          />
        </div>
        <GenericCell
          v-if="statusColumn && record[statusColumn.key]"
          class="max-w-[45%] shrink-0"
          :column="statusColumn"
          :record="record"
          :options="cellOptions"
        />
      </div>
      <span v-if="line" class="truncate text-sm text-ink-gray-6">
        {{ line }}
      </span>
    </RouterLink>
    <!-- the record's actions, then Move to, in one sheet -->
    <div v-if="cardMenu" class="absolute right-2 top-2">
      <KanbanCardMenu
        :doctype="doctype"
        :name="String(record.name)"
        :title="title"
        :groups="moveGroups"
      />
    </div>
    <KanbanCardFoot
      class="mt-1.5 text-sm"
      :record="record"
      :doctype="doctype"
      :meta="meta"
      :route="route"
      :counts="counts"
      :cardActions="cardActions"
      :activityTabs="activityTabs"
      :title="title"
      @created="emit('created')"
    >
      <template #start>
        <span
          v-if="record.modified"
          class="whitespace-nowrap px-1 text-ink-gray-5"
        >
          {{ timestampCell(record.modified).timeAgo }}
        </span>
      </template>
      <DropdownSheet
        v-if="!cardMenu"
        :options="moveOptions"
        :title="__('Move to')"
      >
        <Button
          size="sm"
          variant="ghost"
          icon="lucide-ellipsis"
          :aria-label="__('Move to another column')"
        />
      </DropdownSheet>
    </KanbanCardFoot>
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import KanbanCardFoot from '@/components/Kanban/KanbanCardFoot.vue'
import KanbanCardMenu from '@/components/Kanban/KanbanCardMenu.vue'
import GenericCell from '@/components/ListViews/GenericCell.vue'
import { timestampCell } from '@/composables/useTimelinePreferences'
import { getPhoneLine } from '@/utils/genericListPhone'
import { getCardColumn, getCardStatusColumn } from '@/utils/kanbanCard'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  record: { type: Object, required: true },
  route: { type: Object, required: true },
  titleField: { type: String, default: '' },
  // CRM columns for the card fields, the column field left out
  fields: { type: Array, default: () => [] },
  // linkTitles, meta, statusColors and formatters, as getCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  // [{label, selected, onClick}]: the other columns
  moveOptions: { type: Array, default: () => [] },
  // kanban.js's columns: { fieldname, format, component }
  scriptColumns: { type: Array, default: () => [] },
  // the activity counts to show, from its kanban.js; null shows the default ones
  counts: { type: Array, default: null },
  // what "+" adds, in order, from its kanban.js; null reads activityTabs
  cardActions: { type: Array, default: null },
  // the record page's tabs the doctype's timeline holds, from an old kanban.js class
  activityTabs: { type: Array, default: () => [] },
  // the field the board splits by: a card on a status board has no status dot
  columnField: { type: String, default: null },
  // a ⋯ at the top right with the record's actions and Move to
  cardMenu: { type: Boolean, default: false },
})

// a note or task was added from "+"
const emit = defineEmits(['created'])

const title = computed(
  () => props.record[props.titleField] || props.record.name,
)
const line = computed(() =>
  getPhoneLine(
    props.record,
    props.fields,
    props.cellOptions,
    props.scriptColumns,
  ),
)
const meta = computed(() => props.cellOptions.meta)
const moveGroups = computed(() =>
  props.moveOptions.length
    ? [{ group: __('Move to'), options: props.moveOptions }]
    : [],
)
// the record page's status dot, for a Link status with colours
const statusColumn = computed(() =>
  getCardStatusColumn(
    meta.value,
    props.cellOptions.statusColors,
    props.columnField,
  ),
)
</script>
