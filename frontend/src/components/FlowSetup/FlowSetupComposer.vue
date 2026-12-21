<template>
  <footer class="shrink-0 px-4 pb-4 pt-2">
    <!-- Home's Ask Flow box: the text and the Send button sit the same 10px from every edge -->
    <form
      class="mx-auto flex w-full max-w-[640px] items-end gap-2 rounded-4 border border-outline-gray-2 bg-surface-elevation-2 p-2.5"
      @submit.prevent="send"
    >
      <!-- one line is 20px, centred on the 28px button; it grows to 6 lines, then scrolls -->
      <textarea
        ref="box"
        v-model="text"
        rows="1"
        class="max-h-32 min-w-0 flex-1 resize-none border-0 bg-transparent px-0 py-1 text-p-base leading-5 text-ink-gray-8 placeholder:text-ink-gray-4 focus:ring-0 disabled:cursor-not-allowed"
        :aria-label="__('Message Flow')"
        :disabled="state.down"
        :placeholder="placeholder"
        @keydown.enter="sendOnEnter"
      />
      <!-- an open piece holds the screen's one solid button; typing is its second way -->
      <Button
        type="submit"
        :variant="state.open ? 'subtle' : 'solid'"
        icon="lucide-arrow-up"
        :aria-label="__('Send')"
        :disabled="!text.trim() || isClosed"
      />
    </form>
  </footer>
</template>

<script setup>
import { useTextareaAutosize } from '@vueuse/core'
import { Button } from 'frappe-ui'
import { computed, inject, ref } from 'vue'

const setup = inject('flowSetup')
const { state } = setup
const box = ref(null)
const text = ref('')
useTextareaAutosize({ element: box, input: text })

// Flow is offline or still answering: the next message can be typed, not sent
const isClosed = computed(() => state.down || state.typing)

// typing is the last option under a piece, never the first
const placeholder = computed(() => {
  if (state.down) return __('Flow is offline')
  return state.open && state.open.key !== 'ready'
    ? __("Or tell Flow what's different")
    : __('Message Flow')
})

/* Enter sends, Shift+Enter is a new line, and Enter that confirms an IME word (Safari: keyCode 229) does neither. */
function sendOnEnter(event) {
  if (event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  send()
}

function send() {
  const message = text.value.trim()
  if (!message || isClosed.value) return
  text.value = ''
  setup.send(message)
}
</script>
