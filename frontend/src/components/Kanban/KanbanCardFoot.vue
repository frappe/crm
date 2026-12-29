<!-- A kanban card's foot: the record page's activity counts, then "+" for a note, task or call between the `start` and default slots. -->
<template>
  <div class="flex min-w-0 items-center justify-between gap-2">
    <KanbanActivityCounts
      :route="route"
      :tabs="countTabs"
      :counts="getActivityCounts(record)"
    />
    <div class="flex shrink-0 items-center gap-1">
      <slot name="start" />
      <DropdownSheet
        v-if="actions.length"
        :options="actions"
        :title="__('Add to {0}', [title])"
      >
        <Button
          icon="lucide-plus"
          variant="ghost"
          :size="isPhone ? 'sm' : 'md'"
          :aria-label="__('Add a note, task or call')"
        />
      </DropdownSheet>
      <slot />
    </div>
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import KanbanActivityCounts from '@/components/Kanban/KanbanActivityCounts.vue'
import { isPhone } from '@/composables/phone'
import { callEnabled } from '@/composables/telephony'
import { hasCreatePermission } from '@/data/permission'
import { openActivityForm } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import {
  getActivityCounts,
  getCardActions,
  getCardCountTabs,
  getRecordPhone,
} from '@/utils/kanbanCard'
import { computed } from 'vue'

const props = defineProps({
  record: { type: Object, required: true },
  doctype: { type: String, required: true },
  meta: { type: Object, default: null },
  route: { type: Object, required: true },
  // the activity counts to show, from its kanban.js; null shows the default ones
  counts: { type: Array, default: null },
  // what "+" adds, in order, from its kanban.js; null reads activityTabs
  cardActions: { type: Array, default: null },
  // the record page's tabs the doctype's timeline holds, from an old kanban.js class
  activityTabs: { type: Array, default: () => [] },
  // the card's title, for the phone sheet's title
  title: { type: String, default: '' },
})

// a note or task was added; the board reloads its counts
const emit = defineEmits(['created'])

const countTabs = computed(() => getCardCountTabs(props.meta, props.counts))

const phone = computed(() => getRecordPhone(props.record, props.meta))

const actions = computed(() =>
  getCardActions({
    cardActions: props.cardActions,
    activityTabs: props.activityTabs,
    can: {
      note: hasCreatePermission('FCRM Note'),
      task: hasCreatePermission('CRM Task'),
      call: callEnabled.value,
    },
    phone: phone.value,
  }).map((action) => ({
    label: __(action.label),
    icon: action.icon,
    onClick: () => run(action.key),
  })),
)

function run(key) {
  if (key === 'call') return globalStore().makeCall(phone.value)
  openActivityForm(key, props.doctype, props.record.name, () => emit('created'))
}
</script>
