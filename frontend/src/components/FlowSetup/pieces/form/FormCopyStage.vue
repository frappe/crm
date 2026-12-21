<template>
  <!-- "My form is on <page>": the page the form is copied from -->
  <div class="pt-4">
    <div class="flex flex-wrap items-center gap-2 text-p-base text-ink-gray-8">
      <span>{{ __('My form is on') }}</span>
      <TextInput
        v-model="url"
        class="fill-part w-64 rounded-4 max-sm:w-full"
        :placeholder="__('yourcompany.com/contact')"
        :aria-label="__('Page with your form')"
        :disabled="reading"
        @keydown.enter="copy"
      />
    </div>
    <PieceActions class="mt-5">
      <template v-if="failed && !reading">
        <Button
          variant="solid"
          :label="__('Make a fresh form')"
          :disabled="state.busy"
          @click="fresh"
        />
        <Button
          variant="ghost"
          :label="__('Copy the form')"
          :disabled="!url.trim() || !ready || state.busy"
          @click="copy"
        />
      </template>
      <Button
        v-else
        variant="solid"
        :label="__('Copy the form')"
        :loading="reading"
        :disabled="!url.trim() || !ready || state.busy"
        @click="copy"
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
      <span v-if="reading" class="ms-auto text-base text-ink-gray-5">
        {{ __('Reading the page') }}
      </span>
      <span v-else-if="error" class="ms-auto text-base text-ink-red-4">
        {{ error }}
      </span>
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from '../PieceActions.vue'
import { getCopyFailLine, getCopyPrefill } from './formCopy'
import { Button, TextInput, call } from 'frappe-ui'
import { inject, onBeforeUnmount, ref } from 'vue'

defineProps({
  // the fresh draft is in, so a copy can take its place
  ready: { type: Boolean, default: false },
})
const emit = defineEmits(['copied', 'fresh', 'back'])

const setup = inject('flowSetup')
const { state, setupPreview } = setup
const url = ref(
  getCopyPrefill(setupPreview.brand, setup.status.data?.suggested_website),
)
const reading = ref(false)
const failed = ref(false)
const error = ref('')
// a Stop, or the piece closing, leaves the read that is running unanswered
let attempt = 0

setup.say(
  'flow',
  __(
    "Show me your form's page. I'll copy its fields, sections and columns into a CRM form. Nothing goes live until you publish it.",
  ),
)

async function copy() {
  const page = url.value.trim()
  if (!page || reading.value) return
  const current = ++attempt
  reading.value = true
  error.value = ''
  try {
    const result = await call('crm.api.setup.read_form', { url: page })
    if (current === attempt) showResult(page, result)
  } catch (failure) {
    if (current === attempt)
      error.value = failure?.messages?.[0] || __('Could not read {0}', [page])
  } finally {
    if (current === attempt) reading.value = false
  }
}

function showResult(page, result) {
  setup.say('me', page)
  if (result.fields.length) return emit('copied', result)
  failed.value = true
  setup.say('flow', getCopyFailLine(result))
}

function stop() {
  attempt += 1
  reading.value = false
}

function fresh() {
  setup.say('me', __('Make a fresh form'))
  emit('fresh')
}

function back() {
  setup.say('me', __('Back'))
  emit('back')
}

onBeforeUnmount(() => (attempt += 1))
</script>
