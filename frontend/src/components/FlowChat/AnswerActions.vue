<template>
  <div class="flex flex-col items-start gap-3 pt-3">
    <div class="-ms-1.5 flex items-center gap-0.5">
      <!-- a screen's own actions on the answer, such as Undo, lead the row -->
      <slot />
      <Button
        v-if="reload"
        class="me-1.5 ms-1.5"
        icon-left="lucide-rotate-cw"
        :label="__('Reload page')"
        @click="reloadPage"
      />
      <Button
        variant="ghost"
        size="xs"
        :icon="copied ? 'lucide-check' : 'lucide-copy'"
        :tooltip="__('Copy')"
        @click="copyAnswer"
      />
      <Button
        variant="ghost"
        size="xs"
        icon="lucide-thumbs-up"
        :class="{
          'bg-surface-gray-3 text-ink-gray-9': state.rating === 'Up',
        }"
        :tooltip="
          state.rating === 'Up' ? __('Undo rating') : __('Good response')
        "
        :disabled="busy"
        @click="submit(state.rating === 'Up' ? 'None' : 'Up')"
      />
      <Button
        variant="ghost"
        size="xs"
        icon="lucide-thumbs-down"
        :class="{
          'bg-surface-gray-3 text-ink-gray-9': state.rating === 'Down',
        }"
        :tooltip="
          state.rating === 'Down' ? __('Undo rating') : __('Bad response')
        "
        :disabled="busy"
        @click="state.rating === 'Down' ? submit('None') : askWhy()"
      />
    </div>

    <div
      v-if="state.replies.length"
      class="flex max-w-full flex-wrap items-center gap-1.5"
      :aria-label="
        state.multiSelect ? __('Pick answers') : __('Suggested replies')
      "
    >
      <Button
        v-for="reply in state.replies"
        :key="reply"
        variant="outline"
        class="min-w-0 max-w-full"
        :label="reply"
        :title="reply"
        :icon-left="pickIcon(reply)"
        @click="tap(reply)"
      />
      <Button
        v-if="state.multiSelect && picked.length"
        variant="solid"
        icon-right="lucide-arrow-up"
        :label="__('Send')"
        @click="sendPicked"
      />
    </div>
  </div>
</template>

<script setup>
import { Button, dialog, toast } from 'frappe-ui'
import { computed, ref } from 'vue'
import { askFlow, rate } from './askFlow'

const props = defineProps({
  // a chat from createFlowChat; Home and the palette share theirs
  chat: { type: Object, default: null },
  // the page changed under the chat, such as by a page script Flow saved
  reload: { type: Boolean, default: false },
})
const emit = defineEmits(['send'])

const state = computed(() => props.chat?.state || askFlow)

const copied = ref(false)
const busy = ref(false)
const picked = ref([])

function reloadPage() {
  window.location.reload()
}

async function copyAnswer() {
  await navigator.clipboard.writeText(state.value.answer)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}

// A thumbs-down comment becomes agent memory, so it is asked for, as Flow does.
function askWhy() {
  dialog.prompt({
    title: __('What went wrong?'),
    fields: [
      {
        name: 'comment',
        type: 'textarea',
        label: __('Feedback'),
        placeholder: __('What went wrong? How should it respond instead?'),
      },
    ],
    confirmLabel: __('Submit'),
    onConfirm: ({ values }) => submit('Down', (values.comment || '').trim()),
  })
}

async function submit(rating, comment = '') {
  if (busy.value) return
  busy.value = true
  try {
    const result = await (props.chat?.rate || rate)(rating, comment)
    if (result?.memory)
      toast.success(__('Saved to memory: Flow uses it in your chats.'))
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not save feedback'))
  } finally {
    busy.value = false
  }
}

function pickIcon(reply) {
  if (!state.value.multiSelect) return undefined
  return picked.value.includes(reply) ? 'lucide-square-check' : 'lucide-square'
}

function tap(reply) {
  if (!state.value.multiSelect) return emit('send', reply)
  picked.value = picked.value.includes(reply)
    ? picked.value.filter((item) => item !== reply)
    : [...picked.value, reply]
}

function sendPicked() {
  const replies = state.value.replies.filter((reply) =>
    picked.value.includes(reply),
  )
  picked.value = []
  emit('send', replies.join(', '))
}
</script>
