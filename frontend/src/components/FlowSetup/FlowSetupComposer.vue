<template>
  <footer class="shrink-0 px-4 pb-4 pt-2">
    <div class="mx-auto w-full max-w-[640px]">
      <TextInput
        v-model="text"
        size="lg"
        variant="outline"
        :aria-label="__('Message Flow')"
        :disabled="state.down"
        :placeholder="placeholder"
        @keydown.enter.prevent="send"
      >
        <template #suffix>
          <Button
            variant="solid"
            size="sm"
            icon="lucide-arrow-up"
            :label="__('Send')"
            :disabled="!text.trim() || isClosed"
            @click="send"
          />
        </template>
      </TextInput>
    </div>
  </footer>
</template>

<script setup>
import { Button, TextInput } from 'frappe-ui'
import { computed, inject, ref } from 'vue'

const setup = inject('flowSetup')
const { state } = setup
const text = ref('')

// Flow is offline or still answering: the next message can be typed, not sent
const isClosed = computed(() => state.down || state.typing)

// typing is the last option under a piece, never the first
const placeholder = computed(() => {
  if (state.down) return __('Flow is offline')
  return state.open && state.open.key !== 'ready'
    ? __("Or tell Flow what's different")
    : __('Message Flow')
})

function send(event) {
  const message = text.value.trim()
  // Enter that confirms an IME word (Safari reports it as keyCode 229)
  if (event?.isComposing || event?.keyCode === 229) return
  if (!message || isClosed.value) return
  text.value = ''
  setup.send(message)
}
</script>
