<template>
  <div
    v-if="task"
    class="flex flex-col gap-1"
    :class="{ 'border-b px-5 py-3': !flat }"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="text-sm-medium text-ink-gray-5">{{ __('Next step') }}</span>
      <!-- the last icon, not its button's padding, ends where the due date does -->
      <FollowUpActions class="-me-1.5" :task="task" @change="emit('change')" />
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
</template>
<script setup>
import FollowUpActions from '@/components/FollowUp/FollowUpActions.vue'
import { formatTaskDue, isTaskOverdue, nextFollowUp } from '@/utils/task'
import { Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  tasks: { type: Array, default: () => [] },
  /** Inside a side panel section, which has its own padding and border. */
  flat: { type: Boolean, default: false },
})

const emit = defineEmits(['open', 'change'])

const task = computed(() => nextFollowUp(props.tasks))
</script>
