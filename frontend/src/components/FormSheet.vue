<!-- A create or edit form on a phone: a SheetDialog with the form, and its submit button over Cancel pinned at the foot, full width. The #actions slot replaces the submit button; #title-end draws at the title row's end. -->
<template>
  <SheetDialog
    v-model:open="open"
    :title="title"
    :subtitle="subtitle"
    :dismissible="dismissible"
    :closeOnBack="closeOnBack"
  >
    <template v-if="$slots['title-end']" #title-end>
      <slot name="title-end" />
    </template>
    <slot />
    <template #actions>
      <div class="flex flex-col gap-2">
        <slot name="actions">
          <Button
            size="lg"
            variant="solid"
            :label="submitLabel || __('Create')"
            :loading="loading"
            :disabled="disabled"
            @click="emit('submit')"
          />
        </slot>
        <Button
          size="lg"
          :label="__('Cancel')"
          @click="cancel ? cancel() : (open = false)"
        />
      </div>
    </template>
  </SheetDialog>
</template>

<script setup>
import SheetDialog from '@/components/SheetDialog.vue'

defineProps({
  title: { type: String, default: '' },
  /** A line under the title. */
  subtitle: { type: String, default: '' },
  /** The submit button's label, translated; Create by default. */
  submitLabel: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  /** The submit button waits, as for its record. */
  disabled: { type: Boolean, default: false },
  /** A swipe, a tap outside or Back may close it. */
  dismissible: { type: Boolean, default: true },
  /** Back closes it through an entry of its own; off when the URL holds it open. */
  closeOnBack: { type: Boolean, default: true },
  /** What Cancel does; it closes the sheet by default. */
  cancel: { type: Function, default: null },
})

const open = defineModel('open', { type: Boolean, default: false })
const emit = defineEmits(['submit'])
</script>
