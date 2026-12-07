<!-- A create or edit form on a phone: a SheetDialog with the form, and its submit button over Cancel pinned at the foot, full width. The #actions slot replaces the submit button. -->
<template>
  <SheetDialog v-model:open="open" :title="title" :dismissible="dismissible">
    <slot />
    <template #actions>
      <div class="flex flex-col gap-2">
        <slot name="actions">
          <Button
            size="lg"
            variant="solid"
            :label="submitLabel || __('Create')"
            :loading="loading"
            @click="emit('submit')"
          />
        </slot>
        <Button size="lg" :label="__('Cancel')" @click="open = false" />
      </div>
    </template>
  </SheetDialog>
</template>

<script setup>
import SheetDialog from '@/components/SheetDialog.vue'

defineProps({
  title: { type: String, default: '' },
  /** The submit button's label, translated; Create by default. */
  submitLabel: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  /** A swipe, a tap outside or Back may close it. */
  dismissible: { type: Boolean, default: true },
})

const open = defineModel('open', { type: Boolean, default: false })
const emit = defineEmits(['submit'])
</script>
