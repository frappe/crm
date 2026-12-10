<!-- The editor's Ask Flow row: the request, Flow's steps while it works, and its answer. -->
<template>
  <div class="flex flex-col gap-1.5">
    <span class="text-p-sm text-ink-gray-5">{{ __('Ask Flow') }}</span>
    <!-- the Flow card of Home and the chat card: the turn, then the request row under a hairline -->
    <div
      class="flex flex-col rounded-4 border border-outline-gray-2 bg-surface-elevation-2"
    >
      <div v-if="question" class="flex flex-col px-4 pt-3 pb-3">
        <div class="text-base font-medium text-ink-gray-9">
          {{ question }}
        </div>
        <template v-if="status === 'working'">
          <div
            v-for="step in shownSteps"
            :key="step.id"
            class="flex items-center gap-2 pt-2 text-base text-ink-gray-5"
          >
            <LoadingIndicator v-if="!step.done" class="size-4 shrink-0" />
            <span v-else class="lucide-check size-4 shrink-0" />
            <span class="truncate">{{ getStepLabel(step) }}</span>
          </div>
        </template>
        <FlowAnswer
          v-else-if="status === 'answered' && answer"
          class="pt-2"
          :text="answer"
        />
        <ApprovalCards
          v-else-if="status === 'needs_you' && approval"
          class="!pt-3"
          :approval="approval"
          :answer="answerApproval"
          :approveAll="approveAll"
          @ask-changes="askForChanges"
          @review="emit('open-in-flow')"
        />
        <div v-else class="flex items-center gap-2 pt-2">
          <span
            class="flex-1 text-base"
            :class="status === 'error' ? 'text-ink-red-6' : 'text-ink-gray-5'"
          >
            {{ endNote }}
          </span>
          <Button
            v-if="status === 'error'"
            :label="__('Try again')"
            @click="emit('ask', question)"
          />
          <Button
            v-else-if="status === 'needs_you'"
            :label="__('Open in Flow')"
            @click="emit('open-in-flow')"
          />
        </div>
        <div
          v-if="status === 'answered' && replies.length"
          class="flex flex-wrap gap-2 pt-3"
        >
          <Button
            v-for="reply in replies"
            :key="reply"
            :label="reply"
            @click="emit('ask', reply)"
          />
        </div>
      </div>
      <div v-else-if="isNew" class="flex flex-wrap gap-2 px-3 pt-3">
        <Button
          v-for="idea in ideas"
          :key="idea"
          :label="idea"
          iconLeft="lucide-sparkles"
          @click="useIdea(idea)"
        />
      </div>
      <div
        class="flex items-center gap-2 py-2 pe-2 ps-4"
        :class="{ 'border-t border-outline-gray-1': question }"
      >
        <span
          class="size-4 shrink-0 text-ink-gray-4"
          :class="question ? 'lucide-corner-down-right' : 'lucide-sparkles'"
        />
        <input
          ref="input"
          v-model="request"
          class="min-w-0 flex-1 border-none bg-transparent px-1 py-1.5 text-base text-ink-gray-8 placeholder-ink-gray-4 focus:ring-0 focus:outline-none focus-visible:ring-0 focus-visible:outline-none"
          autocomplete="off"
          :placeholder="placeholder"
          :aria-label="__('Ask Flow')"
          @keydown.enter.prevent="send"
        />
        <Button
          v-if="status === 'working'"
          :label="__('Stop')"
          @click="emit('stop')"
        />
        <Button
          v-else
          variant="solid"
          icon="lucide-arrow-up"
          :aria-label="__('Send to Flow')"
          :disabled="!request.trim()"
          @click="send"
        />
      </div>
    </div>
    <span v-if="!question" class="text-p-sm text-ink-gray-5">
      {{ __('Flow changes nothing until you keep its draft or approve.') }}
    </span>
  </div>
</template>

<script setup>
import ApprovalCards from '@/components/FlowChat/ApprovalCards.vue'
import FlowAnswer from '@/components/FlowChat/FlowAnswer.vue'
import { toolLabel } from '@/components/FlowChat/flowEvents'
import { Button, LoadingIndicator, toast } from 'frappe-ui'
import { computed, onMounted, ref } from 'vue'

const props = defineProps({
  noun: { type: String, required: true },
  isNew: { type: Boolean, default: false },
  question: { type: String, default: '' },
  // idle | working | answered | stopped | needs_you | error
  status: { type: String, required: true },
  steps: { type: Array, default: () => [] },
  answer: { type: String, default: '' },
  replies: { type: Array, default: () => [] },
  // Flow's draft still has errors
  draftHasErrors: { type: Boolean, default: false },
  autofocus: { type: Boolean, default: false },
  // a save Flow waits on, with how to answer it: the palette's approval card
  approval: { type: Object, default: null },
  answerApproval: { type: Function, default: null },
  approveAll: { type: Function, default: null },
})
const emit = defineEmits(['ask', 'stop', 'open-in-flow'])

const request = ref('')
const input = ref(null)
// "Ask for changes" on an approval: the next line is the answer to that call
const changeFor = ref(null)

const ideas = [
  __('Make a field required for a status'),
  __('Hide a tab'),
  __('Add a button to the header'),
]

const placeholder = computed(() => {
  if (changeFor.value) return __('What should Flow do instead?')
  if (!props.question)
    return props.isNew
      ? __('Describe what the {0} page should do', [props.noun])
      : __('Ask Flow to change this script')
  if (props.draftHasErrors) return __('Tell Flow how to fix it')
  return props.replies.length || props.status !== 'answered'
    ? __('Reply to Flow')
    : __('Ask for another change')
})

const endNote = computed(
  () =>
    ({
      answered: __('Done.'),
      stopped: __('Stopped. Your script is unchanged.'),
      needs_you: __(
        'Flow wants to change the site. Here it can only write a draft.',
      ),
      error: __('Flow did not answer. Your script is unchanged.'),
    })[props.status] || '',
)

// the script steps that worked, then what Flow does now; its searches and retries stay out
const SCRIPT_STEPS = ['get_script_context', 'check_script']
const shownSteps = computed(() => {
  // each script step once, as its latest call: Flow may read the context twice
  const shown = new Map()
  for (const step of props.steps)
    if (step.done && !step.failed && SCRIPT_STEPS.includes(step.method))
      shown.set(step.method, step)
  const current = props.steps.at(-1)
  const now = current && !current.done ? current : { id: 'working' }
  shown.delete(now.method)
  return [...shown.values(), now]
})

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

function useIdea(idea) {
  request.value = idea
  input.value?.focus()
}

async function send() {
  const text = request.value.trim()
  if (!text || props.status === 'working') return
  request.value = ''
  if (!changeFor.value || !props.approval) return emit('ask', text)
  const callId = changeFor.value
  changeFor.value = null
  try {
    await props.answerApproval(callId, text)
  } catch (error) {
    request.value = text
    toast.error(
      error?.messages?.[0] || __('Could not send your answer to Flow'),
    )
  }
}

function askForChanges(callId) {
  changeFor.value = callId
  input.value?.focus()
}

onMounted(() => {
  if (props.autofocus) input.value?.focus()
})
</script>
