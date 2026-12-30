<!-- The editor's Ask Flow row: the request, Flow's steps while it works, and its answer. -->
<template>
  <FlowPromptBox
    :chat="chat"
    :status="status"
    :steps="shownSteps"
    :stepLabel="getStepLabel"
    :endNotes="endNotes"
    :ideas="isNew ? ideas : []"
    :placeholder="placeholder"
    :label="__('Ask Flow')"
    :hint="__('Flow changes nothing until you keep its draft or approve.')"
    :autofocus="autofocus"
    @ask="(text) => emit('ask', text)"
    @stop="emit('stop')"
    @open-in-flow="emit('open-in-flow')"
  />
</template>

<script setup>
import FlowPromptBox from '@/components/FlowChat/FlowPromptBox.vue'
import { toolLabel } from '@/components/FlowChat/flowEvents'
import { getShownSteps } from '@/components/PageScripts/flowDraft'
import { computed } from 'vue'

const props = defineProps({
  noun: { type: String, required: true },
  isNew: { type: Boolean, default: false },
  // a chat from createFlowChat: the question, the answer, replies and approvals
  chat: { type: Object, required: true },
  // idle | working | answered | stopped | needs_you | error
  status: { type: String, required: true },
  steps: { type: Array, default: () => [] },
  // Flow's draft still has errors
  draftHasErrors: { type: Boolean, default: false },
  autofocus: { type: Boolean, default: false },
})
const emit = defineEmits(['ask', 'stop', 'open-in-flow'])

const ideas = [
  __('Make a field required for a status'),
  __('Hide a tab'),
  __('Add a button to the header'),
]

const endNotes = {
  answered: __('Done.'),
  stopped: __('Stopped. Your script is unchanged.'),
  needs_you: __(
    'Flow wants to change the site. Here it can only write a draft.',
  ),
  error: __('Flow did not answer. Your script is unchanged.'),
}

const placeholder = computed(() => {
  if (!props.chat.state.question)
    return props.isNew
      ? __('Describe what the {0} page should do', [props.noun])
      : __('Ask Flow to change this script')
  if (props.draftHasErrors) return __('Tell Flow how to fix it')
  return props.chat.state.replies.length || props.status !== 'answered'
    ? __('Reply to Flow')
    : __('Ask for another change')
})

const shownSteps = computed(() => getShownSteps(props.steps))

function getStepLabel(step) {
  if (!step.tool) return __('Working…')
  if (step.method === 'get_script_context')
    return __('Read what a {0} page script can use', [props.noun])
  if (step.method !== 'check_script')
    return toolLabel({ name: step.method || step.tool })
  if (!step.done) return __('Checking a draft')
  return step.problems
    ? __('Checked a draft: {0} problems', [step.problems])
    : __('Checked a draft: no problems')
}
</script>
