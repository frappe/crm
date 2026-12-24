<!-- A phone record's Email and Comment composer: CRM's CommunicationArea in a bottom sheet. -->
<template>
  <BottomSheet
    v-model:open="isOpen"
    :title="kind === 'email' ? __('Email') : __('Comment')"
  >
    <!-- the sheet's title names the composer, so the Reply / Comment switch row is left out -->
    <div class="pb-4 [&>div:first-child]:hidden">
      <CommunicationArea
        v-if="isOpen"
        ref="area"
        v-model="doc"
        v-model:reload="sent"
        :doctype="doctype"
        :canEmail="canEmail"
      />
    </div>
  </BottomSheet>
</template>

<script setup>
import CommunicationArea from '@/components/CommunicationArea.vue'
import { useBackClose } from '@/composables/phone'
import { BottomSheet } from 'frappe-ui'
import { ref, watch } from 'vue'

defineProps({
  doctype: { type: String, required: true },
  canEmail: { type: Boolean, default: false },
})

const emit = defineEmits(['sent'])

const doc = defineModel('doc', { type: Object, required: true })

const isOpen = ref(false)
const kind = ref('comment')
const area = ref(null)
const sent = ref(false)
let address = ''

useBackClose(
  () => isOpen.value,
  () => (isOpen.value = false),
)

/** Opens the Email or Comment composer; an email can start with a recipient. */
function open(composer, to = '') {
  kind.value = composer
  address = to
  isOpen.value = true
}

watch(area, (composer) => {
  if (!composer) return
  if (kind.value === 'comment') return composer.openCommentBox()
  composer.openEmailBox()
  if (address) composer.editor.toEmails = [address]
})

// the composer hides its box once it sends or discards: the sheet goes with it
watch(
  () => area.value && !area.value.show && !area.value.showComment,
  (closed) => closed && (isOpen.value = false),
)

watch(sent, (value) => {
  if (!value) return
  sent.value = false
  emit('sent')
})

defineExpose({ open })
</script>
