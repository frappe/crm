<!-- A record's next step as a phone glance row: the task, its due date and Done; with no task, "No next step" and Follow up. -->
<template>
  <span
    class="lucide-calendar-clock size-4 shrink-0 text-ink-gray-5"
    aria-hidden="true"
  />
  <template v-if="task">
    <span class="flex min-w-0 flex-1 items-baseline gap-2">
      <span class="truncate text-lg text-ink-gray-8">{{ task.title }}</span>
      <span
        class="shrink-0 whitespace-nowrap text-base"
        :class="isTaskOverdue(task) ? 'text-ink-red-7' : 'text-ink-gray-5'"
      >
        {{ formatTaskDue(task) }}
      </span>
    </span>
    <Button
      variant="ghost"
      icon="lucide-circle-check"
      :label="__('Mark as done')"
      :loading="saving"
      @click.stop="markDone(task)"
    />
  </template>
  <template v-else>
    <span class="min-w-0 flex-1 truncate text-lg text-ink-gray-5">
      {{ __('No next step') }}
    </span>
    <Button :label="__('Follow up')" @click.stop="followUp" />
  </template>
</template>

<script setup>
import { openFollowUpSheet } from '@/components/FollowUp/followUpSheet'
import { useFollowUpChange } from '@/composables/followUp'
import { getRecordTasks, reloadRecordActivities } from '@/data/recordActivities'
import { formatTaskDue, isTaskOverdue, nextFollowUp } from '@/utils/task'
import { Button } from 'frappe-ui'
import { computed } from 'vue'

// the page also passes doc and section
defineOptions({ inheritAttrs: false })

const props = defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  /** A new follow-up's title when its note is left empty. */
  followUpTitle: { type: String, required: true },
})

const task = computed(() =>
  nextFollowUp(getRecordTasks(props.doctype, props.docname)),
)

const { saving, markDone } = useFollowUpChange(reload)

function followUp() {
  openFollowUpSheet({
    doctype: props.doctype,
    docname: props.docname,
    title: props.followUpTitle,
    onCreated: reload,
  })
}

function reload() {
  reloadRecordActivities(props.doctype, props.docname)
}
</script>
