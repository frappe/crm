<template>
  <!-- "My form is on <page>", or a screenshot of the form dropped, pasted or chosen -->
  <div
    class="-mx-3 -mb-3 mt-1 rounded-6 px-3 pb-3 pt-3 transition-colors duration-200 motion-reduce:transition-none"
    :class="{ 'bg-surface-gray-2': dragging }"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <input
      ref="fileInput"
      type="file"
      :accept="SHOT_TYPES.join(',')"
      class="hidden"
      @change="onSelect"
    />
    <div class="flex flex-wrap items-center gap-2 text-p-base text-ink-gray-8">
      <span>{{ __('My form is on') }}</span>
      <TextInput
        v-model="url"
        class="fill-part w-64 rounded-4 max-sm:w-full"
        :placeholder="__('yourcompany.com/contact')"
        :aria-label="__('Page with your form')"
        :disabled="!!reading"
        @keydown.enter="copy"
      />
    </div>
    <div
      class="mt-3 flex min-h-8 items-center gap-3 text-base"
      :class="{ 'max-sm:hidden': !isReadingShot }"
    >
      <LoadingIndicator
        v-if="isReadingShot"
        class="size-4 shrink-0 text-ink-gray-5"
      />
      <span
        v-else
        class="lucide-image size-4 shrink-0 text-ink-gray-5"
        aria-hidden="true"
      />
      <span class="min-w-0 flex-1 truncate text-ink-gray-7">
        {{ shotLine }}
      </span>
    </div>
    <PieceActions class="mt-4" :primary="primary" no-leave>
      <Button
        v-if="failed && !reading"
        variant="ghost"
        :label="__('Make a fresh form')"
        :disabled="state.busy"
        @click="fresh"
      />
      <Button
        v-else-if="!reading"
        variant="ghost"
        :label="__('Choose a screenshot')"
        :disabled="!ready || state.busy"
        @click="chooseShot"
      />
      <Button
        v-if="reading"
        variant="ghost"
        :label="__('Stop')"
        @click="stop"
      />
      <Button
        v-else
        variant="ghost"
        :label="__('Back')"
        :disabled="state.busy"
        @click="back"
      />
      <template v-if="reading" #hint>
        {{
          isReadingShot ? __('This can take a minute') : __('Reading the page')
        }}
      </template>
      <template v-else-if="error" #hint>
        <span class="text-ink-red-4">{{ error }}</span>
      </template>
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from '../PieceActions.vue'
import { getCopyFailLine, getCopyPrefill } from './formCopy'
import {
  SHOT_TYPES,
  getPastedImage,
  getShotProblem,
  discardShot,
  uploadShot,
} from './formShot'
import { Button, LoadingIndicator, TextInput, call } from 'frappe-ui'
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  // the fresh draft is in, so a copy can take its place
  ready: { type: Boolean, default: false },
})
const emit = defineEmits(['copied', 'fresh', 'back'])

const setup = inject('flowSetup')
const { state, setupPreview } = setup
const url = ref(
  getCopyPrefill(setupPreview.brand, setup.status.data?.suggested_website),
)
// '', 'page', 'upload' (the screenshot) or 'shot' (the model reads it)
const reading = ref('')
const shotName = ref('')
const failed = ref(false)
const error = ref('')
const dragging = ref(false)
const fileInput = ref(null)
// a Stop, or the piece closing, leaves the read that is running unanswered
let attempt = 0

const isReadingShot = computed(() => ['upload', 'shot'].includes(reading.value))
// a failed read offers a screenshot; else the page's form is copied
const primary = computed(() =>
  failed.value && !reading.value
    ? {
        label: __('Choose a screenshot'),
        iconLeft: 'lucide-image',
        disabled: !props.ready || state.busy,
        onClick: chooseShot,
      }
    : {
        label: __('Copy the form'),
        loading: reading.value === 'page',
        disabled:
          !url.value.trim() ||
          !props.ready ||
          state.busy ||
          isReadingShot.value,
        onClick: copy,
      },
)
const shotLine = computed(() => {
  if (reading.value === 'upload') return __('Uploading {0}', [shotName.value])
  if (reading.value === 'shot') return __('Reading {0}', [shotName.value])
  return failed.value
    ? __('Drop a screenshot of the form here (.png, .jpg)')
    : __('Or drop a screenshot of the form here (.png, .jpg)')
})

setup.say(
  'flow',
  __(
    "Show me your form's page, or a screenshot of the form. I'll copy its fields, sections and columns into a CRM form. Nothing goes live until you publish it.",
  ),
)

function canRead() {
  return props.ready && !state.busy && !reading.value
}

function copy() {
  const page = url.value.trim()
  if (!page || !canRead()) return
  read('page', page, () => call('crm.api.setup.read_form', { url: page }))
}

function readShot(file) {
  if (!file || !canRead()) return
  const problem = getShotProblem(file)
  if (problem) return (error.value = problem)
  shotName.value = file.name
  read('upload', file.name, async (current) => {
    const fileUrl = await uploadShot(file)
    if (current !== attempt) return discardShot(fileUrl)
    reading.value = 'shot'
    return call('crm.api.setup.read_form_image', { file_url: fileUrl })
  })
}

async function read(kind, meLine, getResult) {
  const current = ++attempt
  reading.value = kind
  error.value = ''
  try {
    const result = await getResult(current)
    if (current === attempt && result) showResult(meLine, result)
  } catch (failure) {
    if (current === attempt)
      error.value = failure?.messages?.[0] || __('Could not read {0}', [meLine])
  } finally {
    if (current === attempt) reading.value = ''
  }
}

function showResult(meLine, result) {
  setup.say('me', meLine)
  if (result.fields.length) return emit('copied', result)
  failed.value = true
  setup.say('flow', getCopyFailLine(result))
}

function chooseShot() {
  fileInput.value?.click()
}

function onSelect(event) {
  readShot(event.target.files?.[0])
  event.target.value = ''
}

function onPaste(event) {
  const image = getPastedImage(event)
  if (!image) return
  event.preventDefault()
  readShot(image)
}

function onDragEnter() {
  if (canRead()) dragging.value = true
}

function onDragLeave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) dragging.value = false
}

function onDrop(event) {
  const wasDragging = dragging.value
  dragging.value = false
  if (wasDragging) readShot(event.dataTransfer?.files?.[0])
}

function stop() {
  attempt += 1
  reading.value = ''
}

function fresh() {
  setup.say('me', __('Make a fresh form'))
  emit('fresh')
}

function back() {
  setup.say('me', __('Back'))
  emit('back')
}

onMounted(() => document.addEventListener('paste', onPaste))
onBeforeUnmount(() => {
  attempt += 1
  document.removeEventListener('paste', onPaste)
})
</script>
