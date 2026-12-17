<template>
  <!-- a right-click: Mark as done, Reschedule, Open task, then Arrange page -->
  <ActionContextMenu v-if="task" :groups="menuGroups">
    <div
      class="flex min-w-0 grow flex-col gap-1"
      :class="{ 'border-b px-5 py-3': !flat }"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm-medium text-ink-gray-5">{{
          __('Next step')
        }}</span>
        <!-- the last icon, not its button's padding, ends where the due date does -->
        <FollowUpActions
          ref="actions"
          class="-me-1.5"
          :task="task"
          @change="emit('change')"
        />
      </div>
      <button
        type="button"
        class="flex items-center justify-between gap-3 text-left"
        @click="emit('open', task)"
      >
        <span class="min-w-0 truncate text-base text-ink-gray-8">
          {{ task.title }}
        </span>
        <Tooltip :text="formatTaskDue(task, 'long')">
          <span
            class="shrink-0 whitespace-nowrap text-sm leading-5"
            :class="isTaskOverdue(task) ? 'text-ink-red-7' : 'text-ink-gray-5'"
          >
            {{ formatTaskDue(task) }}
          </span>
        </Tooltip>
      </button>
    </div>
  </ActionContextMenu>
</template>
<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { groupsOf, useRecordMenu } from '@/components/ContextMenu/recordMenu'
import FollowUpActions from '@/components/FollowUp/FollowUpActions.vue'
import { formatTaskDue, isTaskOverdue, nextFollowUp } from '@/utils/task'
import { Tooltip } from 'frappe-ui'
import { computed, useTemplateRef } from 'vue'

const props = defineProps({
  tasks: { type: Array, default: () => [] },
  /** Inside a side panel section, which has its own padding and border. */
  flat: { type: Boolean, default: false },
})

const emit = defineEmits(['open', 'change'])

const task = computed(() => nextFollowUp(props.tasks))

const actions = useTemplateRef('actions')
const menu = useRecordMenu()
const menuGroups = computed(() =>
  menu.isOn()
    ? groupsOf(
        [
          ...(actions.value?.items || []),
          {
            label: __('Open task'),
            icon: 'lucide-arrow-up-right',
            onClick: () => emit('open', task.value),
          },
        ],
        [menu.arrangeItem()],
      )
    : [],
)
</script>
