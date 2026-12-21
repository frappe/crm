<template>
  <div
    class="group flex min-h-10 items-center gap-3"
    @dragover.prevent
    @drop.prevent="emit('drop')"
  >
    <span
      draggable="true"
      class="flex w-4 shrink-0 cursor-grab items-center text-ink-gray-4 max-sm:hidden"
      :class="REVEAL"
      :title="__('Drag to reorder')"
      @dragstart="emit('dragstart')"
      @dragend="emit('dragend')"
    >
      <LucideGripVertical class="size-4" aria-hidden="true" />
    </span>
    <Tooltip :text="__('Every lead needs this field')" :disabled="!row.locked">
      <span class="flex shrink-0">
        <Checkbox
          size="md"
          :model-value="on"
          :disabled="row.locked || disabled"
          :aria-label="__('Show {0} on the form', [row.label])"
          @update:model-value="emit('change', { on: $event })"
        />
      </span>
    </Tooltip>
    <TextInput
      ref="labelInput"
      variant="ghost"
      class="min-w-0 flex-1 font-medium sm:w-56 sm:flex-none"
      :model-value="row.label"
      :placeholder="__('Field name')"
      :disabled="disabled"
      :aria-label="__('Label')"
      @update:model-value="emit('change', { label: $event })"
    />
    <div class="w-28 shrink-0 sm:w-36">
      <!-- a field made by a failed publish keeps its type for the retry -->
      <Select
        v-if="row.isNew"
        variant="ghost"
        :model-value="row.type"
        :options="typeOptions"
        :disabled="disabled || Boolean(row.fieldname)"
        :aria-label="__('Field type')"
        @update:model-value="emit('change', { type: $event })"
      />
      <span v-else class="block truncate px-2 text-base text-ink-gray-5">
        {{ getTypeLabel(row) }}
      </span>
    </div>
    <span class="flex-1 max-sm:hidden" />
    <span class="flex size-7 shrink-0">
      <Button
        v-if="row.isNew"
        variant="ghost"
        icon="lucide-x"
        :label="__('Remove field')"
        :tooltip="__('Remove this new field')"
        :disabled="disabled"
        @click="emit('remove')"
      />
    </span>
    <!-- a phone can't drag or hover: order and columns are set in the editor -->
    <span class="flex w-14 shrink-0 max-sm:hidden" :class="REVEAL">
      <template v-if="movable">
        <Button
          variant="ghost"
          icon="lucide-chevron-up"
          :label="__('Move up')"
          :disabled="disabled || isFirst"
          @click="emit('move', -1)"
        />
        <Button
          variant="ghost"
          icon="lucide-chevron-down"
          :label="__('Move down')"
          :disabled="disabled || isLast"
          @click="emit('move', 1)"
        />
      </template>
    </span>
  </div>
</template>

<script setup>
import { NEW_FIELD_TYPES, getTypeLabel } from './formDraft'
import { Button, Checkbox, Select, TextInput, Tooltip } from 'frappe-ui'
import LucideGripVertical from '~icons/lucide/grip-vertical'
import { onMounted, useTemplateRef } from 'vue'

// reorder controls show on the row's hover or keyboard focus only
const REVEAL =
  'opacity-0 transition-opacity duration-150 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none'

/* One field of the web form draft; edits go up as `change` patches. */
const props = defineProps({
  row: { type: Object, required: true },
  // on the form (ticked)
  on: { type: Boolean, default: false },
  // off-form rows have no order to change
  movable: { type: Boolean, default: true },
  // a row just added with "New field": its label is typed first
  focusOnMount: { type: Boolean, default: false },
  isFirst: { type: Boolean, default: false },
  isLast: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits([
  'change',
  'move',
  'remove',
  'dragstart',
  'dragend',
  'drop',
])

const labelInput = useTemplateRef('labelInput')
onMounted(() => {
  if (props.focusOnMount) labelInput.value?.focus()
})

const typeOptions = NEW_FIELD_TYPES.map((type) => ({
  label: type.label(),
  value: type.value,
}))
</script>
