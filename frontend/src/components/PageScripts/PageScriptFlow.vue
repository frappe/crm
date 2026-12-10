<!-- The editor's Ask Flow row: the request, Flow's steps while it works, and its answer. -->
<template>
  <div class="flex flex-col gap-1.5">
    <div class="flex h-5 items-center justify-between">
      <span class="text-p-sm text-ink-gray-5">
        {{ question ? __('Flow') : __('Ask Flow') }}
      </span>
      <Button
        v-if="status === 'working'"
        variant="ghost"
        size="sm"
        :label="__('Stop')"
        @click="emit('stop')"
      />
    </div>
    <!-- one bordered box, as a chat composer: the turn above, the request field below -->
    <div
      class="flex flex-col gap-1 rounded-lg border border-outline-gray-2 p-1.5 focus-within:border-outline-gray-4"
    >
      <div
        v-if="question || isNew"
        class="flex flex-col gap-1 px-1.5 pt-0.5"
        :class="{ 'pb-1': status === 'working' }"
      >
        <template v-if="question">
          <div class="flex items-start gap-3">
            <span class="w-12 shrink-0 text-p-base leading-7 text-ink-gray-5">
              {{ __('You') }}
            </span>
            <span class="flex-1 py-1 text-p-base text-ink-gray-8">
              {{ question }}
            </span>
          </div>
          <template v-if="status === 'working'">
            <div
              v-for="step in shownSteps"
              :key="step.id"
              class="flex h-8 items-center gap-3"
            >
              <span class="flex w-12 shrink-0">
                <LoadingIndicator v-if="!step.done" class="size-4" />
                <span
                  v-else
                  class="lucide-circle-check size-4 text-ink-gray-5"
                />
              </span>
              <span class="flex-1 truncate text-p-base text-ink-gray-8">
                {{ getStepLabel(step) }}
              </span>
              <span
                v-if="step.method"
                class="font-mono text-p-sm text-ink-gray-5"
              >
                {{ step.method }}
              </span>
            </div>
          </template>
          <div v-else class="flex items-start gap-3">
            <span class="w-12 shrink-0 text-p-base leading-7 text-ink-gray-5">
              {{ __('Flow') }}
            </span>
            <div class="flex min-w-0 flex-1 items-center gap-2 py-1">
              <FlowAnswer
                v-if="status === 'answered' && answer"
                class="min-w-0 flex-1 text-p-base"
                :text="answer"
              />
              <span
                v-else
                class="flex-1 text-p-base"
                :class="
                  status === 'error' ? 'text-ink-red-6' : 'text-ink-gray-6'
                "
              >
                {{ endNote }}
              </span>
              <Button
                v-if="status === 'error'"
                variant="subtle"
                :label="__('Try again')"
                @click="emit('ask', question)"
              />
              <Button
                v-else-if="status === 'needs_you'"
                variant="subtle"
                :label="__('Open in Flow')"
                @click="emit('open-in-flow')"
              />
            </div>
          </div>
          <div
            v-if="status === 'answered' && replies.length"
            class="flex flex-wrap gap-2 ps-[60px]"
          >
            <Button
              v-for="reply in replies"
              :key="reply"
              variant="subtle"
              :label="reply"
              @click="emit('ask', reply)"
            />
          </div>
        </template>
        <div v-else class="flex flex-wrap gap-2">
          <Button
            v-for="idea in ideas"
            :key="idea"
            variant="subtle"
            :label="idea"
            @click="request = idea"
          />
        </div>
      </div>
      <!-- hidden, not removed: a removed field blurs and writes its old text back -->
      <div v-show="status !== 'working'">
        <TextInput
          ref="input"
          v-model="request"
          variant="ghost"
          :placeholder="placeholder"
          :aria-label="__('Ask Flow')"
          @keydown.enter.prevent="send"
        >
          <template #prefix>
            <span class="lucide-sparkles size-4 text-ink-gray-5" />
          </template>
          <template #suffix>
            <Button
              variant="ghost"
              size="sm"
              icon="lucide-arrow-up"
              :aria-label="__('Send to Flow')"
              :disabled="!request.trim()"
              @click="send"
            />
          </template>
        </TextInput>
      </div>
    </div>
    <span v-if="!question" class="text-p-sm text-ink-gray-5">
      {{ __('Flow changes nothing until you keep its draft.') }}
    </span>
  </div>
</template>

<script setup>
import FlowAnswer from '@/components/FlowChat/FlowAnswer.vue'
import { toolLabel } from '@/components/FlowChat/flowEvents'
import { Button, LoadingIndicator, TextInput } from 'frappe-ui'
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
})
const emit = defineEmits(['ask', 'stop', 'open-in-flow'])

const request = ref('')
const input = ref(null)

const ideas = [
  __('Make a field required for a status'),
  __('Hide a tab'),
  __('Add a button to the header'),
]

const placeholder = computed(() => {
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

function send() {
  const text = request.value.trim()
  if (!text) return
  emit('ask', text)
  request.value = ''
}

onMounted(() => {
  if (props.autofocus) input.value?.focus()
})
</script>
