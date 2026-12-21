<!-- An Ask Flow box: the request, Flow's steps while it works, its answer or approvals. -->
<template>
  <div class="flex flex-col gap-1.5">
    <span v-if="label" class="text-p-sm text-ink-gray-5">{{ label }}</span>
    <div
      class="flex flex-col rounded-4 border border-outline-gray-2 bg-surface-elevation-2"
    >
      <div v-if="state.question" class="flex flex-col px-4 pt-3 pb-3">
        <div class="text-base font-medium text-ink-gray-9">
          {{ state.question }}
        </div>
        <template v-if="status === 'working'">
          <div
            v-for="step in steps"
            :key="step.id"
            class="flex items-center gap-2 pt-2 text-base text-ink-gray-5"
          >
            <LoadingIndicator v-if="!step.done" class="size-4 shrink-0" />
            <span v-else class="lucide-check size-4 shrink-0" />
            <span class="truncate">{{ stepLabel(step) }}</span>
          </div>
        </template>
        <FlowAnswer
          v-else-if="status === 'answered' && state.answer"
          class="pt-2"
          :text="state.answer"
        />
        <ApprovalCards
          v-else-if="status === 'needs_you' && state.approval"
          class="!pt-3"
          :approval="state.approval"
          :answer="chat.answerApproval"
          :approveAll="chat.approveAll"
          @ask-changes="askForChanges"
          @review="emit('open-in-flow')"
        />
        <div v-else class="flex items-center gap-2 pt-2">
          <span
            class="flex-1 text-base"
            :class="status === 'error' ? 'text-ink-red-6' : 'text-ink-gray-5'"
          >
            {{ endNotes[status] || '' }}
          </span>
          <Button
            v-if="status === 'error'"
            :label="__('Try again')"
            @click="emit('ask', state.question)"
          />
          <Button
            v-else-if="status === 'needs_you'"
            :label="__('Open in Flow')"
            @click="emit('open-in-flow')"
          />
        </div>
        <AnswerActions
          v-if="status === 'answered' && state.answer"
          :chat="chat"
          @send="(reply) => emit('ask', reply)"
        />
      </div>
      <div v-else-if="ideas.length" class="flex flex-wrap gap-2 px-3 pt-3">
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
        :class="{ 'border-t border-outline-gray-1': state.question }"
      >
        <span
          class="size-4 shrink-0 text-ink-gray-4"
          :class="
            state.question ? 'lucide-corner-down-right' : 'lucide-sparkles'
          "
        />
        <input
          ref="input"
          v-model="request"
          class="min-w-0 flex-1 border-none bg-transparent px-1 py-1.5 text-base text-ink-gray-8 placeholder-ink-gray-4 focus:ring-0 focus:outline-none focus-visible:ring-0 focus-visible:outline-none"
          autocomplete="off"
          :placeholder="
            changeFor ? __('What should Flow do instead?') : placeholder
          "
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
    <span v-if="hint && !state.question" class="text-p-sm text-ink-gray-5">
      {{ hint }}
    </span>
  </div>
</template>

<script setup>
import AnswerActions from '@/components/FlowChat/AnswerActions.vue'
import ApprovalCards from '@/components/FlowChat/ApprovalCards.vue'
import FlowAnswer from '@/components/FlowChat/FlowAnswer.vue'
import { Button, LoadingIndicator, toast } from 'frappe-ui'
import { computed, onMounted, ref } from 'vue'

const props = defineProps({
  // a chat from createFlowChat: the question, the answer, replies and approvals
  chat: { type: Object, required: true },
  // idle | working | answered | stopped | needs_you | error
  status: { type: String, required: true },
  steps: { type: Array, default: () => [] },
  stepLabel: { type: Function, required: true },
  endNotes: { type: Object, default: () => ({}) },
  ideas: { type: Array, default: () => [] },
  placeholder: { type: String, default: '' },
  label: { type: String, default: '' },
  hint: { type: String, default: '' },
  autofocus: { type: Boolean, default: false },
})
const emit = defineEmits(['ask', 'stop', 'open-in-flow'])

const state = computed(() => props.chat.state)
const request = ref('')
const input = ref(null)
// "Ask for changes" on an approval: the next line is the answer to that call
const changeFor = ref(null)

function focus() {
  input.value?.focus()
}

function reset() {
  request.value = ''
  changeFor.value = null
}

function useIdea(idea) {
  request.value = idea
  focus()
}

async function send() {
  const text = request.value.trim()
  if (!text || props.status === 'working') return
  request.value = ''
  if (!changeFor.value || !state.value.approval) return emit('ask', text)
  const callId = changeFor.value
  changeFor.value = null
  try {
    await props.chat.answerApproval(callId, text)
  } catch (error) {
    request.value = text
    toast.error(
      error?.messages?.[0] || __('Could not send your answer to Flow'),
    )
  }
}

function askForChanges(callId) {
  changeFor.value = callId
  focus()
}

onMounted(() => {
  if (props.autofocus) focus()
})

defineExpose({ focus, reset })
</script>
