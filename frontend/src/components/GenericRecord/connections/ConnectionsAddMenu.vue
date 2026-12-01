<!-- The Connections section's +: a searchable menu of the doctypes a new linked record can be, a sheet on a phone. Emits the picked doctype. -->
<template>
  <SheetPicker
    v-if="isPhone"
    class="!w-auto"
    :options="options"
    :sheetTitle="label"
    @update:modelValue="(doctype) => doctype && emit('pick', doctype)"
  >
    <template #target="{ togglePopover }">
      <Button
        variant="ghost"
        icon="lucide-plus"
        :label="label"
        @click.stop="togglePopover"
      />
    </template>
  </SheetPicker>
  <Combobox
    v-else
    trigger="button"
    :modelValue="null"
    :options="options"
    :placeholder="__('Search')"
    @update:selectedOption="(option) => option && emit('pick', option.value)"
  >
    <template #trigger="{ open, setOpen }">
      <Button
        variant="ghost"
        icon="lucide-plus"
        :label="label"
        :tooltip="label"
        @click.stop="setOpen(!open)"
      />
    </template>
  </Combobox>
</template>

<script setup>
import SheetPicker from '@/components/Controls/SheetPicker.vue'
import { isPhone } from '@/composables/phone'
import { Button, Combobox } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** The doctypes, as getCreateOptions gives them. */
  createOptions: { type: Array, required: true },
})

const emit = defineEmits(['pick'])

const label = __('New connection')
const options = computed(() =>
  props.createOptions.map(({ doctype }) => ({
    label: __(doctype),
    value: doctype,
  })),
)
</script>
