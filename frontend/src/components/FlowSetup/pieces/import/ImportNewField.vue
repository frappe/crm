<template>
  <Popover v-model:open="open" align="end">
    <template #trigger>
      <Button
        variant="ghost"
        theme="green"
        :label="__('New')"
        :tooltip="__('New field details')"
        :disabled="disabled"
      />
    </template>
    <div class="flex w-80 flex-col gap-3 p-4">
      <TextInput
        :model-value="column.label"
        :label="__('Label')"
        :disabled="Boolean(column.fieldname)"
        @update:model-value="emit('change', { label: $event })"
      />
      <Select
        :model-value="column.type"
        :label="__('Type')"
        :options="types"
        :disabled="Boolean(column.fieldname)"
        @update:model-value="emit('change', { type: $event })"
      />
      <div
        v-if="column.type === 'dropdown'"
        class="flex flex-wrap items-center gap-1.5"
      >
        <Badge
          v-for="choice in choices"
          :key="choice"
          size="lg"
          :label="choice"
        />
      </div>
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm text-ink-gray-5">
          {{ hint }}
        </span>
        <Button :label="__('Done')" @click="open = false" />
      </div>
    </div>
  </Popover>
</template>

<script setup>
import { NEW_FIELD_TYPES } from './importColumns'
import { Badge, Button, Popover, Select, TextInput } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  column: { type: Object, required: true },
  wholeFile: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['change'])
const open = defineModel('open', { type: Boolean, default: false })

// a dropdown's choices are the values seen, so it needs the whole file in the preview
const types = computed(() =>
  NEW_FIELD_TYPES.filter(
    (type) => type.key !== 'dropdown' || props.wholeFile,
  ).map((type) => ({ label: type.label(), value: type.key })),
)

const choices = computed(() => [...new Set(props.column.values)])

const hint = computed(() =>
  props.column.fieldname
    ? __('Made on the last import')
    : __('Shows in Details › More details'),
)
</script>
