<!-- A phone record's Comment writer in a bottom sheet; Email opens the record email writer, a bottom sheet of its own. -->
<template>
  <!-- empty on a phone; it tells the writer that the record's page is open -->
  <RecordEmailDock class="hidden" :doctype="doctype" :name="doc.name" />
  <BottomSheet v-model:open="isOpen" :title="__('Comment')">
    <div class="pb-4">
      <CommentWriter
        v-if="isOpen"
        ref="area"
        v-model="doc"
        :doctype="doctype"
        :compact="false"
        @sent="emit('sent')"
      />
    </div>
  </BottomSheet>
</template>

<script setup>
import CommentWriter from '@/components/CommentWriter.vue'
import { useBackClose } from '@/composables/phone'
import { onRecordEmailSent, openRecordEmail } from '@/composables/recordEmail'
import { RecordEmailDock } from '@framework/ui/components/Composer'
import { BottomSheet } from 'frappe-ui'
import { ref, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
})

const emit = defineEmits(['sent'])

const doc = defineModel('doc', { type: Object, required: true })

const isOpen = ref(false)
const area = ref(null)

onRecordEmailSent(props.doctype, doc.value.name, () => emit('sent'))

useBackClose(
  () => isOpen.value,
  () => (isOpen.value = false),
)

/** Opens the Email or Comment writer; an email can start with a recipient. */
function open(writer, to = '') {
  if (writer === 'email') return openRecordEmail(props.doctype, doc.value, to)
  isOpen.value = true
}

watch(area, (writer) => writer?.open())

// the writer hides once it sends or discards: the sheet goes with it
watch(
  () => area.value && !area.value.show,
  (closed) => closed && (isOpen.value = false),
)

defineExpose({ open })
</script>
