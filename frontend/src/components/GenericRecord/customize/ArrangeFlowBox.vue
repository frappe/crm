<!-- The Ask Flow box of Arrange page mode, docked under the centre on its lanes, on CRM's Flow card: at rest three example asks; while Flow works its steps and Stop; then one line per change it made (hover a line to light its item), Undo, Flow's answer and replies, or its approval card when it asks to save. It shows only the latest ask. -->
<template>
  <div
    class="flex flex-col rounded-4 border border-outline-gray-2 bg-surface-elevation-2"
  >
    <div v-if="state.question" class="flex flex-col px-4 pb-3 pt-3">
      <div class="text-base font-medium text-ink-gray-9">
        {{ state.question }}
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
      <ApprovalCards
        v-else-if="status === 'needs_you' && state.approval"
        class="!pt-3"
        :approval="state.approval"
        :answer="chat.answerApproval"
        :approveAll="chat.approveAll"
        @ask-changes="askForChanges"
        @review="chat.openInFlow"
      />
      <template v-else-if="outcome?.kind === 'applied'">
        <div class="flex flex-col pt-1.5">
          <div
            v-for="line in outcome.lines"
            :key="line.id"
            class="flex h-7.5 items-center gap-2.5 text-base text-ink-gray-7"
            @mouseenter="arrange.lightLine(line)"
            @mouseleave="arrange.lightLine(null)"
          >
            <span class="size-4 shrink-0 text-ink-gray-5" :class="line.icon" />
            <span class="truncate">
              <span
                v-for="(part, index) in line.parts"
                :key="index"
                :class="part.isName && 'font-medium text-ink-gray-9'"
                >{{ part.text }}</span
              >
            </span>
          </div>
        </div>
        <AnswerActions :chat="chat" @send="ask">
          <Button
            class="me-1 ms-1.5"
            iconLeft="lucide-undo-2"
            :label="__('Undo')"
            @click="arrange.undo"
          />
        </AnswerActions>
      </template>
      <div
        v-else-if="outcome?.kind === 'undone'"
        class="flex items-center gap-2 pt-2"
      >
        <span class="flex-1 text-base text-ink-gray-5">
          {{ __('Undone. The page is as it was before this ask.') }}
        </span>
        <Button
          iconLeft="lucide-redo-2"
          :label="__('Redo')"
          @click="arrange.redo"
        />
      </div>
      <template v-else-if="status === 'answered'">
        <FlowAnswer v-if="state.answer" class="pt-2" :text="state.answer" />
        <p v-if="draftNote" class="pt-2 text-base text-ink-gray-5">
          {{ draftNote }}
        </p>
        <div v-if="links.length" class="flex flex-wrap gap-2 pt-3">
          <Dropdown
            v-if="links.includes('fields')"
            :options="editFieldsOptions"
          >
            <Button
              :label="__('Open Edit fields')"
              iconRight="lucide-chevron-down"
            />
          </Dropdown>
          <Button
            v-if="links.includes('scripts')"
            :label="__('Open Page scripts')"
            iconRight="lucide-arrow-up-right"
            @click="emit('open-page-scripts')"
          />
        </div>
        <AnswerActions v-if="state.answer" :chat="chat" @send="ask" />
      </template>
      <div v-else class="flex items-center gap-2 pt-2">
        <span
          class="flex-1 text-base"
          :class="status === 'error' ? 'text-ink-red-6' : 'text-ink-gray-5'"
        >
          {{ endNote }}
        </span>
        <Button
          v-if="status === 'error' || status === 'stopped'"
          :label="__('Try again')"
          @click="ask(state.question)"
        />
        <Button
          v-else-if="status === 'needs_you'"
          :label="__('Open in Flow')"
          @click="chat.openInFlow"
        />
      </div>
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
        :class="state.question ? 'lucide-corner-down-right' : 'lucide-sparkles'"
      />
      <input
        ref="input"
        v-model="request"
        class="min-w-0 flex-1 border-none bg-transparent px-1 py-1.5 text-base text-ink-gray-8 placeholder-ink-gray-4 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
        autocomplete="off"
        :placeholder="placeholder"
        :aria-label="__('Ask Flow')"
        @keydown.enter.prevent="send"
      />
      <Button
        v-if="status === 'working'"
        :label="__('Stop')"
        @click="chat.stop"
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
</template>

<script setup>
import AnswerActions from '@/components/FlowChat/AnswerActions.vue'
import ApprovalCards from '@/components/FlowChat/ApprovalCards.vue'
import FlowAnswer from '@/components/FlowChat/FlowAnswer.vue'
import { toolLabel } from '@/components/FlowChat/flowEvents'
import { getShownSteps } from '@/components/PageScripts/flowDraft'
import { Button, Dropdown, LoadingIndicator, toast } from 'frappe-ui'
import { computed, ref, useTemplateRef } from 'vue'
import { getIdeas } from './arrangeFlow'
import { useArrangeFlow } from './useArrangeFlow'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The page's noun, such as "Deal". */
  label: { type: String, required: true },
  /** useCustomizePage's edit mode. */
  customize: { type: Object, required: true },
})
const emit = defineEmits(['open-page-scripts', 'open-edit-fields'])

const arrange = useArrangeFlow({
  doctype: props.doctype,
  customize: props.customize,
})
const { flow, outcome } = arrange
const chat = flow.chat
const state = computed(() => chat.state)
const status = computed(() => flow.status.value)
const shownSteps = computed(() => getShownSteps(flow.turn.value.steps))

const request = ref('')
const input = useTemplateRef('input')
// "Ask for changes" on an approval: the next line is the answer to that call
const changeFor = ref(null)

const ideas = computed(() => getIdeas(props.customize.state))

const placeholder = computed(() => {
  if (changeFor.value) return __('What should Flow do instead?')
  if (!state.value.question)
    return __('Ask Flow to arrange the {0} page', [props.label])
  return __('Reply to Flow')
})

const endNote = computed(
  () =>
    ({
      stopped: __('Stopped. The page did not change.'),
      needs_you: __('Flow is waiting for you in Flow.'),
      error: __('Flow could not finish. The page did not change.'),
    })[status.value] || '',
)

// why a draft Flow wrote did not land on the page
const draftNote = computed(
  () =>
    ({
      same: __('Flow’s draft leaves the page as it is.'),
      not_layout: __(
        'Flow’s draft changes more than the layout, so the page did not change.',
      ),
      unknown: __(
        'Flow’s draft names an item this page cannot change, so the page did not change.',
      ),
      has_errors: __(
        'Flow’s draft has errors, so the page did not change.',
      ),
    })[outcome.value?.kind] || '',
)

// where an ask that is not about arranging goes: Flow's answer names it
const links = computed(() => {
  if (outcome.value?.kind === 'applied') return []
  const text = state.value.answer || ''
  const found = []
  if (/edit fields/i.test(text)) found.push('fields')
  if (/page scripts?/i.test(text) || outcome.value?.kind === 'not_layout')
    found.push('scripts')
  return found
})

const editFieldsOptions = [
  {
    label: __('Details'),
    icon: 'lucide-file-text',
    onClick: () => emit('open-edit-fields', 'details'),
  },
  {
    label: __('Side panel'),
    icon: 'lucide-panel-right',
    onClick: () => emit('open-edit-fields', 'side-panel'),
  },
]

function getStepLabel(step) {
  if (!step.tool) return __('Working…')
  if (step.method === 'get_script_context')
    return __('Read the {0} page layout', [props.label])
  if (step.method !== 'check_script')
    return toolLabel({ name: step.method || step.tool })
  return step.done
    ? __('Checked the new layout')
    : __('Checking the new layout')
}

function ask(text) {
  return arrange.ask(text)
}

function useIdea(idea) {
  request.value = idea
  input.value?.focus()
}

async function send() {
  const text = request.value.trim()
  if (!text || status.value === 'working') return
  request.value = ''
  if (!changeFor.value || !state.value.approval) return ask(text)
  const callId = changeFor.value
  changeFor.value = null
  try {
    await chat.answerApproval(callId, text)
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
</script>
