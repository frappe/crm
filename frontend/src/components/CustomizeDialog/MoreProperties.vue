<!-- The end of a field's panel: a "More" group that folds, on a hairline, with the properties that fit the field's type (moreProperties.js), and "All properties" for the rest, in the desk's Customize Form in a new tab. -->
<template>
  <div class="mt-2 flex flex-col border-t border-outline-gray-1">
    <!-- a fold title as the panel's others (FieldsToAdd): a Button would put a fill on it -->
    <button
      type="button"
      class="flex h-[42px] w-full shrink-0 select-none items-center gap-1.5 text-left"
      :aria-expanded="isOpen"
      @click="isOpen = !isOpen"
    >
      <span class="text-base font-semibold text-ink-gray-8">
        {{ __('More') }}
      </span>
      <span
        class="size-4 shrink-0 text-ink-gray-5"
        :class="isOpen ? 'lucide-chevron-up' : 'lucide-chevron-down'"
        aria-hidden="true"
      />
    </button>
    <template v-if="isOpen">
      <PropertyRow
        v-for="row in rows"
        :key="row.key"
        :label="row.label"
        :top="row.kind === 'options'"
      >
        <Switch
          v-if="row.kind === 'switch'"
          :modelValue="Boolean(field[row.key]) !== Boolean(row.inverted)"
          :disabled="!canChange"
          @update:modelValue="
            (value) => change(row.key, value !== Boolean(row.inverted) ? 1 : 0)
          "
        />
        <Select
          v-else-if="row.kind === 'select'"
          :modelValue="String(field[row.key] ?? '')"
          :options="row.options"
          size="md"
          class="w-full"
          :disabled="!canChange"
          @update:modelValue="(value) => change(row.key, value)"
        />
        <OptionRows
          v-else-if="row.kind === 'options'"
          :modelValue="getOptionRows(field.options)"
          @update:modelValue="
            (rows) => change('options', getOptionsText(rows, field.options))
          "
        />
        <TextInput
          v-else
          :modelValue="field[row.key]"
          :type="row.kind === 'number' ? 'number' : 'text'"
          size="md"
          class="w-full"
          :placeholder="row.placeholder ?? __('None')"
          :disabled="!canChange"
          @update:modelValue="(value) => change(row.key, value)"
        />
      </PropertyRow>
      <div class="-ml-2 flex h-10 items-center">
        <Button
          variant="ghost"
          icon-right="lucide-arrow-up-right"
          :label="__('All properties')"
          class="!text-ink-gray-6"
          :tooltip="__('Open {0} in Customize Form', [doctype])"
          :href="getCustomizeFormUrl(doctype)"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
import { Button, Select, Switch, TextInput } from 'frappe-ui'
import { computed } from 'vue'
import {
  getCustomizeFormUrl,
  getMoreRows,
  getOptionRows,
  getOptionsText,
} from './moreProperties'
import OptionRows from './OptionRows.vue'
import PropertyRow from './PropertyRow.vue'

const props = defineProps({
  /** The field's properties; a change goes out as `change` (key, value). */
  field: { type: Object, required: true },
  /** The field's DocType, which "All properties" opens. */
  doctype: { type: String, required: true },
  canChange: { type: Boolean, default: false },
})
const emit = defineEmits(['change'])
/** Open or folded; the dialog keeps it from one field to the next. */
const isOpen = defineModel('open', { type: Boolean, default: false })

const rows = computed(() => getMoreRows(props.field))
const change = (key, value) => emit('change', key, value)
</script>
