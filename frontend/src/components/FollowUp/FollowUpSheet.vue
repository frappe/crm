<!-- Follow up on a phone: the desktop popover as a bottom sheet. -->
<template>
  <BottomSheet v-model:open="open" :title="__('Follow up')">
    <div class="px-4 pb-6">
      <FollowUpForm
        :doctype="doctype"
        :docname="docname"
        :title="title"
        @created="onCreated"
        @close="open = false"
      />
    </div>
  </BottomSheet>
</template>

<script setup>
import FollowUpForm from '@/components/FollowUp/FollowUpForm.vue'
import { useBackClose } from '@/composables/phone'
import { BottomSheet } from 'frappe-ui'

defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  title: { type: String, required: true },
})

const emit = defineEmits(['created'])

const open = defineModel({ type: Boolean })

useBackClose(
  () => open.value,
  () => (open.value = false),
)

function onCreated(task) {
  open.value = false
  emit('created', task)
}
</script>
