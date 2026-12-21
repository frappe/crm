<!-- The note editor on an open call card in the Inbox pane: the call's note, or a new one. Save (or ⌘Enter) writes it to the call log, Cancel (or Escape) leaves it as it was. -->
<template>
  <div class="flex flex-col gap-2" @keydown="onKeydown">
    <RichTextField
      ref="field"
      class="rounded-4 border border-outline-gray-2 px-3 py-2 focus-within:border-outline-gray-4"
      editorClass="prose-f text-p-base text-ink-gray-8 min-h-16 max-h-80 overflow-auto"
      :content="content"
      :placeholder="__('Take a note…')"
      @change="(value) => (content = value)"
    />
    <div class="flex justify-end gap-2">
      <Button variant="ghost" :label="__('Cancel')" @click="emit('close')" />
      <Button
        variant="subtle"
        :label="__('Save')"
        :loading="saving"
        :disabled="isEmpty"
        @click="save"
      />
    </div>
  </div>
</template>

<script setup>
import RichTextField from '@/components/RichTextField.vue'
import { htmlToText } from '@/utils'
import { Button, call, toast } from 'frappe-ui'
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue'

const props = defineProps({
  /** The call log's name. */
  callName: { type: String, required: true },
  /** The call's note, `{ name, content }`, or null for a new one. */
  note: { type: Object, default: null },
})

/** `saved`: the note was written, `{ name, content }`; `close`: the editor is done, saved or not. */
const emit = defineEmits(['saved', 'close'])

const content = ref(props.note?.content || '')
const saving = ref(false)
const isEmpty = computed(() => !htmlToText(content.value).trim())

const field = useTemplateRef('field')
// the caret goes after the note's text, to add to it
onMounted(async () => {
  await nextTick()
  const editor = field.value?.$el.querySelector('[contenteditable]')
  if (!editor) return
  editor.focus()
  const range = document.createRange()
  range.selectNodeContents(editor)
  range.collapse(false)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(range)
})

async function save() {
  if (isEmpty.value || saving.value) return
  saving.value = true
  try {
    const note = await call(
      'crm.api.integrations.telephony.add_note_to_call_log',
      {
        call_sid: props.callName,
        note: props.note
          ? { name: props.note.name, content: content.value }
          : { content: content.value },
      },
    )
    emit('saved', { name: note.name, content: content.value })
    emit('close')
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not save the note'))
  } finally {
    saving.value = false
  }
}

function onKeydown(event) {
  if (event.key === 'Escape') {
    event.stopPropagation()
    emit('close')
  } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    save()
  }
}
</script>
