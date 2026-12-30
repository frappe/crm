<template>
  <Dialog v-model:open="shown" size="2xl">
    <template #title>
      <div class="flex items-center gap-2">
        <span class="lucide-sparkles size-5 text-ink-gray-5" />
        <h3 class="text-2xl-semibold leading-6 text-ink-gray-8">
          {{ automationName ? __('Edit with Flow') : __('Create with Flow') }}
        </h3>
      </div>
    </template>
    <template #default>
      <FlowPromptBox
        ref="box"
        :chat="flow.chat"
        :status="flow.status.value"
        :steps="shownSteps"
        :stepLabel="stepLabel"
        :endNotes="endNotes"
        :ideas="ideas"
        :placeholder="placeholder"
        :label="
          automationName
            ? __('Describe what you want to change')
            : __('Describe the trigger and what should happen')
        "
        :hint="
          automationName
            ? __('Flow preserves everything you do not ask to change.')
            : __('Flow creates a disabled draft after you approve it.')
        "
        @ask="ask"
        @stop="flow.chat.stop"
        @open-in-flow="flow.chat.openInFlow"
      />
    </template>
  </Dialog>
</template>

<script setup>
import FlowPromptBox from '@/components/FlowChat/FlowPromptBox.vue'
import { toolLabel } from '@/components/FlowChat/flowEvents'
import { getShownAutomationSteps, useAutomationFlow } from './automationFlow'
import { Dialog } from 'frappe-ui'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'

const shown = defineModel({ type: Boolean, default: false })
const props = defineProps({
  automationName: { type: String, default: '' },
})
const emit = defineEmits(['saved'])
const flow = useAutomationFlow()
const box = ref(null)
// turn.saved is rebuilt on every row, so emit each saved automation once
let emitted = ''

const ideas = computed(() =>
  props.automationName
    ? [
        __('Add another action'),
        __('Change when this automation runs'),
        __('Add a condition before an action'),
      ]
    : [
        __('Follow up when a new lead arrives'),
        __('Notify me when a deal is won'),
        __('Assign leads based on their source'),
      ],
)

const placeholder = computed(() => {
  if (flow.state.question) return __('Reply to Flow')
  return props.automationName
    ? __('Describe the change')
    : __('When this happens, do that…')
})

const endNotes = computed(() => ({
  answered: __('Done.'),
  needs_you: __('Flow is waiting for you.'),
  ...(props.automationName
    ? {
        stopped: __('Stopped. No changes were saved.'),
        error: __('Flow did not answer. No changes were saved.'),
      }
    : {
        stopped: __('Stopped. No automation was created.'),
        error: __('Flow did not answer. No automation was created.'),
      }),
}))

const shownSteps = computed(() =>
  getShownAutomationSteps(flow.turn.value.steps),
)

watch(
  () => flow.turn.value.saved,
  (saved) => {
    if (!saved?.name || saved.name === emitted) return
    emitted = saved.name
    emit('saved', saved)
  },
)

watch(shown, (value) => {
  if (!value) return flow.chat.stop()
  flow.chat.newChat()
  emitted = ''
  box.value?.reset()
  nextTick(() => box.value?.focus())
})
onUnmounted(() => flow.chat.dispose())

function stepLabel(step) {
  if (!step.tool) return __('Working…')
  if (step.method === 'get_automation_capabilities')
    return step.done
      ? __('Read available triggers and actions')
      : __('Reading available triggers and actions')
  if (step.method === 'validate_action_params')
    return step.done ? __('Validated an action') : __('Validating an action')
  if (step.method === 'insert')
    return step.done
      ? __('Created the disabled draft')
      : __('Creating the draft')
  return toolLabel({ name: step.method || step.tool })
}

function ask(text) {
  return flow.ask(text, props.automationName)
}
</script>
