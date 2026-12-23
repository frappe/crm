<!-- The selection bar at phone width: it takes the bottom bar's place while rows are being selected. -->
<template>
  <div
    ref="bar"
    class="flex shrink-0 items-center gap-2 border-t border-outline-gray-2 bg-surface-base px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]"
    role="toolbar"
    :aria-label="__('Selection')"
  >
    <span class="text-base-medium tabular-nums text-ink-gray-9">
      {{ __('{0} selected', [selection.length]) }}
    </span>
    <Button
      v-if="selection.length < total"
      variant="ghost"
      :label="__('Select all')"
      @click="emit('selectAll')"
    />
    <div class="flex-1" />
    <DropdownSheet :options="actions" :title="title">
      <Button
        variant="solid"
        :label="__('Actions')"
        iconRight="lucide-chevron-up"
        :disabled="!selection.length || !actions.length"
      />
    </DropdownSheet>
    <Button
      variant="ghost"
      icon="lucide-x"
      :aria-label="__('Stop selecting')"
      @click="emit('done')"
    />
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import {
  useHidePhoneBar,
  useToastsAbovePhoneBar,
} from '@/composables/phoneShell'
import { useTemplateRef } from 'vue'

defineProps({
  // the Actions sheet's options: the bulk actions, or one record's groups
  actions: { type: Array, default: () => [] },
  // the sheet's title: "N selected", or the one picked record's name
  title: { type: String, default: '' },
  // the rows loaded on the page, which Select all picks
  total: { type: Number, default: 0 },
})

const emit = defineEmits(['selectAll', 'done'])

const selection = defineModel('selection', { type: Array, default: () => [] })

useHidePhoneBar()
useToastsAbovePhoneBar(useTemplateRef('bar'))
</script>
