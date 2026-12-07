<!-- A new follow-up on a phone: an optional note, then a date that adds it; More options opens the full task form. -->
<template>
  <div class="flex flex-col gap-2">
    <TextInput
      v-model="note"
      size="lg"
      :placeholder="title"
      :disabled="creating"
    />
    <FollowUpDatesPhone :disabled="creating" @select="create" />
    <button
      type="button"
      class="flex h-12 items-center gap-3 border-t border-outline-gray-1 text-base text-ink-gray-8 active:bg-surface-gray-2"
      @click="openFullForm"
    >
      <span
        class="lucide-chevron-right size-5 shrink-0 text-ink-gray-6"
        aria-hidden="true"
      />
      {{ __('More options') }}
    </button>
  </div>
</template>

<script setup>
import FollowUpDatesPhone from '@/components/FollowUp/FollowUpDatesPhone.vue'
import { openFollowUpForm, useAddFollowUp } from '@/composables/followUp'
import { TextInput, toast } from 'frappe-ui'
import { ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  /** The task's title when the note is left empty. */
  title: { type: String, required: true },
})

// `close`: the full task form opened in its place
const emit = defineEmits(['created', 'close'])

const { addFollowUp, recordCreated } = useAddFollowUp()

const note = ref('')
const creating = ref(false)

async function create(dueDate) {
  creating.value = true
  try {
    const task = await addFollowUp({ ...taskFields(), dueDate })
    note.value = ''
    emit('created', task)
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not add the follow-up'))
  } finally {
    creating.value = false
  }
}

function openFullForm() {
  openFollowUpForm({
    ...taskFields(),
    afterInsert: (task) => {
      recordCreated(props.doctype)
      emit('created', task)
    },
  })
  note.value = ''
  emit('close')
}

function taskFields() {
  return {
    doctype: props.doctype,
    docname: props.docname,
    title: note.value.trim() || props.title,
  }
}
</script>
