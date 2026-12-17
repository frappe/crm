<!-- A record's next step, the soonest open task with a due date, as a side panel section: on a desktop the task with Done and Reschedule; in a phone's sheet the task with the same actions, or a new follow-up when there is none. -->
<template>
  <NextFollowUp
    v-if="!isPhone"
    flat
    :tasks="tasks"
    @open="openTask"
    @change="reload"
  />
  <div v-else-if="task" class="flex flex-col gap-4">
    <button
      type="button"
      class="flex flex-col items-start gap-1 text-left"
      @click="openTask(task)"
    >
      <span class="text-base-medium text-ink-gray-9">{{ task.title }}</span>
      <span
        class="text-base"
        :class="isTaskOverdue(task) ? 'text-ink-red-7' : 'text-ink-gray-5'"
      >
        {{ formatTaskDue(task, 'long') }}
      </span>
    </button>
    <Button
      size="lg"
      iconLeft="lucide-check"
      :label="__('Mark as done')"
      :loading="saving"
      @click="markDone(task)"
    />
    <div class="flex flex-col">
      <span class="text-sm-medium text-ink-gray-5">{{ __('Reschedule') }}</span>
      <FollowUpDatesPhone
        :disabled="saving"
        @select="(date) => reschedule(task, date)"
      />
    </div>
  </div>
  <FollowUpForm
    v-else
    :doctype="doctype"
    :docname="docname"
    :title="followUpTitle"
    @created="reload"
  />
</template>

<script setup>
import FollowUpDatesPhone from '@/components/FollowUp/FollowUpDatesPhone.vue'
import FollowUpForm from '@/components/FollowUp/FollowUpForm.vue'
import NextFollowUp from '@/components/FollowUp/NextFollowUp.vue'
import { openTaskForm, useFollowUpChange } from '@/composables/followUp'
import { isPhone } from '@/composables/phone'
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

const tasks = computed(() => getRecordTasks(props.doctype, props.docname))
const task = computed(() => nextFollowUp(tasks.value))

const { saving, markDone, reschedule } = useFollowUpChange(reload)

function openTask(shown) {
  openTaskForm(shown, reload)
}

function reload() {
  reloadRecordActivities(props.doctype, props.docname)
}
</script>
