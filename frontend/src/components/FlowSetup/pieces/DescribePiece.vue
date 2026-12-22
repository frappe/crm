<template>
  <!-- while Flow answers, its typing line stands in for the card: the answer is in the chat already -->
  <PieceFrame v-if="!(waiting && state.typing)">
    <!-- Flow's follow-up question: a row answers it at once -->
    <div v-if="stage === 'asking' && question" class="pt-4">
      <h3 class="text-base font-medium text-ink-gray-9">
        {{ question.question }}
      </h3>
      <PieceChoices
        :choices="choiceRows"
        :disabled="isWorking"
        :loading="picked"
        @pick="pick"
      />
      <TextInput
        v-if="isOther"
        ref="otherInput"
        v-model="other"
        class="mt-1"
        :placeholder="__('Your answer')"
        :aria-label="__('Your answer to {0}', [question.question])"
        :disabled="isWorking"
        @keydown.enter.prevent="answerOther"
      />
      <PieceActions class="mt-3" :primary="otherPrimary" no-leave>
        <Button
          variant="ghost"
          :label="__('Skip')"
          :disabled="isWorking"
          @click="answerQuestion({ skipped: true }, 'skip')"
        />
        <template v-if="question.total > 1" #hint>
          {{ __('{0} of {1}', [question.number, question.total]) }}
        </template>
      </PieceActions>
    </div>

    <!-- Flow drafts every part: one row each, then the review list -->
    <div v-else-if="stage === 'drafting' || stage === 'failed'" class="pt-2">
      <DraftingRows
        v-if="stage === 'drafting'"
        :parts="setup.draft.data?.parts"
        :working="!isDrafted"
      />
      <PieceStatus
        v-else
        state="failed"
        :text="__('I could not draft your CRM just now.')"
      />
      <PieceActions
        class="mt-3"
        :primary="
          stage === 'failed'
            ? { label: __('Try again'), onClick: draftAgain }
            : null
        "
        no-leave
      >
        <Button
          variant="ghost"
          :label="
            stage === 'failed' ? __('Go step by step instead') : __('Stop')
          "
          :disabled="isDrafted"
          @click="stopDrafting"
        />
      </PieceActions>
    </div>

    <div v-else-if="!isLoaded" class="pt-2">
      <PieceStatus state="loading" :text="__('Loading')" />
    </div>

    <!-- the description went (a reload, or Flow failed): Flow's next turn decides -->
    <div v-else-if="isSent" class="pt-2">
      <PieceStatus
        :state="state.failed || state.down ? 'empty' : 'loading'"
        :text="__('Waiting for Flow')"
      />
      <PieceActions class="mt-2" :skip="__('Skip')" :disabled="state.typing" />
    </div>

    <div v-else class="pt-4">
      <h3 class="text-base font-medium text-ink-gray-9">
        {{ __('How do you sell?') }}
      </h3>
      <Textarea
        v-model="description"
        class="mt-3 !text-p-base"
        size="md"
        :rows="5"
        :placeholder="
          __(
            'How leads reach you · what happens between an enquiry and an order · who works on them',
          )
        "
        :aria-label="__('How do you sell?')"
        :disabled="waiting"
      />
      <div
        v-for="url in files"
        :key="url"
        class="flex h-10 items-center gap-2 text-base text-ink-gray-8"
      >
        <span
          class="lucide-file size-4 shrink-0 text-ink-gray-5"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 truncate">{{ getFileName(url) }}</span>
        <Button
          variant="ghost"
          icon="lucide-x"
          :tooltip="__('Remove')"
          :aria-label="__('Remove {0}', [getFileName(url)])"
          :disabled="waiting"
          @click="files = files.filter((file) => file !== url)"
        />
      </div>
      <PieceActions
        class="mt-3"
        :primary="continuePrimary"
        :skip="__('Skip')"
        :disabled="isWorking"
      >
        <FileUploader
          v-if="files.length < MAX_FILES"
          @success="(file) => files.push(file.file_url)"
        >
          <template #default="{ openFileSelector, uploading, progress }">
            <Button
              variant="ghost"
              icon-left="lucide-paperclip"
              :label="
                uploading ? __('Uploading {0}%', [progress]) : __('Add a file')
              "
              :disabled="waiting || uploading"
              @click="openFileSelector"
            />
          </template>
        </FileUploader>
      </PieceActions>
    </div>
  </PieceFrame>

  <!-- the step-by-step path, under the card: the same as Skip -->
  <Button
    v-if="isLoaded && stage === 'describe' && !waiting && !isSent && !isChange"
    class="mt-2"
    variant="ghost"
    icon-left="lucide-list"
    :label="__('Go step by step instead')"
    :disabled="isWorking"
    @click="step.skip()"
  />
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import PieceChoices from './PieceChoices.vue'
import PieceFrame from './PieceFrame.vue'
import PieceStatus from './PieceStatus.vue'
import DraftingRows from './review/DraftingRows.vue'
import { getFollowUpLine } from '../steps/describe'
import { useStep } from '../useStep'
import { getSiteFacts } from '../website'
import { Button, FileUploader, TextInput, Textarea, toast } from 'frappe-ui'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

// save_setup_draft keeps at most 5 files and 3 follow-ups
const MAX_FILES = 5
const MAX_FOLLOW_UPS = 3

/*
 * The describe-first card (#4362): how they sell, then Flow's follow-up
 * questions (`setup.asking`), one at a time. The card saves the description
 * and each answer to the draft before Flow gets it. Once Flow drafts, or ends a
 * turn with no question, the step is done and Channels opens. When Flow drafts,
 * the card approves the draft, shows its rows while Flow writes it, then opens the
 * review list (#4363); Stop goes step by step.
 */
const step = useStep({ take })
const { setup, state, isChange } = step
const { asking } = setup

const stage = ref('describe')
const description = ref('')
const files = ref([])
// a turn from this card is out, or a reload waits for Flow's run
const waiting = ref(false)
// the description is saved and went to Flow
const isSent = ref(false)
// the stored draft is read: a reload mid-run must not flash an empty card
const isLoaded = ref(false)
// the question on the card: the pending call goes while its answer is out
const question = ref(null)
const picked = ref(null)
const isOther = ref(false)
const other = ref('')
const otherInput = ref(null)
// the approved draft is in: its rows are done, and the review list opens
const isDrafted = ref(false)

const isWorking = computed(
  () => waiting.value || state.typing || step.isWorking.value,
)

const continuePrimary = computed(() => ({
  label: __('Continue'),
  // Flow still answering takes no message
  disabled: !description.value.trim() || waiting.value || state.typing,
  loading: waiting.value && !state.failed && !state.down,
  onClick: sendDescription,
}))

const otherPrimary = computed(() =>
  isOther.value
    ? {
        label: __('Continue'),
        disabled: !other.value.trim() || isWorking.value,
        loading: picked.value === 'other',
        onClick: answerOther,
      }
    : null,
)

const choiceRows = computed(() => [
  ...question.value.choices.map((label, index) => ({
    key: `choice-${index}`,
    icon: 'lucide-circle',
    label,
  })),
  { key: 'other', icon: 'lucide-pencil', label: __('Something else') },
])

onMounted(async () => {
  await setup.loadDraft()
  const stored = setup.draft.data ?? {}
  description.value = stored.description ?? ''
  files.value = [...(stored.files ?? [])]
  isLoaded.value = true
  if (isChange) return
  if (!stored.description) return openWithFlow()
  // a reload after the description went: Flow's question or its draft decides
  isSent.value = waiting.value = true
  await setup.idle()
  if (asking.value || setup.drafting.value) return decide()
  // nothing waits on the card: the description may never have reached Flow, so it can go again
  isSent.value = waiting.value = false
})

// a turn from this card ended: the next question, or the step is done
watch(
  () => state.typing,
  (typing) => !typing && waiting.value && decide(),
)

function decide() {
  if (state.open?.key !== step.key) return
  // Flow failed: its Try again runs the turn again, and this runs once it ends
  if (state.failed || state.down) return (picked.value = null)
  if (asking.value) {
    question.value = asking.value
    stage.value = 'asking'
    return endWait()
  }
  if (setup.drafting.value) return approveDraft()
  step.finish({ line: step.entry.result() })
}

/* Flow's draft_setup is approved: its tool writes the draft, then the review list opens. */
async function approveDraft() {
  stage.value = 'drafting'
  endWait()
  step.say('flow', __('Drafting your CRM. Nothing is saved yet.'))
  const isApproved = await setup.approveDraft()
  if (stage.value !== 'drafting' || state.open?.key !== step.key) return
  await setup.draft.reload()
  if (!isApproved || !Object.keys(setup.draft.data?.parts ?? {}).length)
    return (stage.value = 'failed')
  isDrafted.value = true
  step.finish({ line: step.entry.result(), next: { key: 'review' } })
}

/* Stop, or a failed draft: the step-by-step path, at Channels. */
async function stopDrafting() {
  stage.value = 'stopped'
  await setup.stopDraft()
  step.skip()
}

/* The description goes to Flow again: it drafts again, and the card approves it. */
function draftAgain() {
  stage.value = 'describe'
  sendDescription()
}

/*
 * Flow says what the website read found and asks how they sell, once a run: a
 * reload (its Welcome back line is there) or a failed turn gets CRM's line instead.
 */
async function openWithFlow() {
  const hasAnswer = () =>
    getLines().some((message) => message.kind === 'answer')
  if (hasAnswer()) return
  if (!getLines().length) await setup.draftPiece(step.key, getOpening())
  // Flow said nothing (an empty reply, or a tool call only): CRM asks instead, once
  const line = __(
    'Tell me how you sell: how leads reach you, what happens until an order, and who works on them.',
  )
  const isSaid = getLines().some((message) => message.text === line)
  if (!hasAnswer() && !isSaid && state.open?.key === step.key)
    step.say('flow', line)
}

function getLines() {
  return state.messages.filter((message) => message.section === 'about')
}

// the opening turn's format is the agent's contract (crm#4392)
function getOpening() {
  const facts = {
    domain: setup.setupPreview.brand.website ?? '',
    brand_name: '',
    description: '',
    emails: [],
    ...getSiteFacts(setup),
  }
  facts.brand_name = step.status.value.brand?.brand_name || facts.brand_name
  return `Context: describe-first. The website read found ${JSON.stringify(facts)}. Say what it found and ask how they sell; their description comes next.`
}

/* The description goes to the draft first (draft_setup refuses without it), then to Flow. */
async function sendDescription() {
  const text = description.value.trim()
  if (!text || waiting.value) return
  waiting.value = true
  // the answers stay with the description they were given for: sent again after a reload, it keeps them
  const isSame = text === setup.draft.data?.description
  const saved = await step.run(() =>
    setup.saveDraft({
      description: text,
      files: files.value,
      ...(!isSame && { follow_ups: [] }),
    }),
  )
  if (!saved) return (waiting.value = false)
  isSent.value = true
  // a question or a draft Flow made before the description is closed: the description goes as a message
  if (asking.value || setup.drafting.value) setup.settle(step.key)
  if (!(await setup.send(text, { toPiece: false })))
    isSent.value = waiting.value = false
}

function pick(choice) {
  if (choice.key !== 'other')
    return answerQuestion({ answer: choice.label }, choice.key)
  isOther.value = true
  nextTick(() => otherInput.value?.focus())
}

function answerOther() {
  const text = other.value.trim()
  if (text) answerQuestion({ answer: text }, 'other')
}

/* Each answer is saved to the draft before Flow gets it: the card is the answers' one owner. */
async function answerQuestion(payload, key) {
  const asked = question.value
  if (!asked || isWorking.value) return
  picked.value = key
  waiting.value = true
  const stored = (setup.draft.data?.follow_ups ?? []).filter(
    (followUp) => followUp.question !== asked.question,
  )
  // what the draft keeps (save_setup_draft refuses more, and the card could not go on)
  const followUp = {
    question: asked.question.slice(0, 300),
    choices: asked.choices.slice(0, 6).map((choice) => choice.slice(0, 140)),
    ...payload,
    ...(payload.answer && { answer: payload.answer.slice(0, 1000) }),
  }
  const saved = await step.run(() =>
    setup.saveDraft({
      follow_ups: [...stored, followUp].slice(-MAX_FOLLOW_UPS),
    }),
  )
  if (!saved) return stopWaiting()
  step.say('flow', asked.question)
  if (!(await setup.replyToFollowUp(payload, getFollowUpLine(payload))))
    endWait()
}

function stopWaiting() {
  waiting.value = false
  picked.value = null
}

// a new question: its own Something else
function endWait() {
  stopWaiting()
  isOther.value = false
  other.value = ''
}

/* Text typed in the chat box while the card waits: the description, or the question's answer. */
function take(text) {
  // the card is busy: the text would reach Flow without the card saving it
  if (waiting.value || !isLoaded.value) {
    toast.info(__('Flow is still answering. Send it once its question shows.'))
    return true
  }
  if (stage.value === 'asking') {
    answerQuestion({ answer: text }, 'other')
    return true
  }
  description.value = text
  sendDescription()
  return true
}

function getFileName(url) {
  return decodeURIComponent(url.split('/').pop())
}
</script>
