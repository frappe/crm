<template>
  <BottomSheet v-if="phone" v-model:open="open" :aria-label="__('Add field')">
    <FormFieldPickerList
      v-if="open"
      phone
      :fields
      :field-noun="fieldNoun"
      @pick="pick"
    />
  </BottomSheet>
  <Button
    v-if="phone"
    variant="ghost"
    size="lg"
    icon-left="lucide-plus"
    :label="__('Add field')"
    @click="open = true"
  />
  <Popover v-else v-model:open="open" side="bottom" align="start" :offset="4">
    <template #trigger>
      <Button
        variant="ghost"
        icon-left="lucide-plus"
        :label="__('Add field')"
      />
    </template>
    <template #default>
      <FormFieldPickerList :fields :field-noun="fieldNoun" @pick="pick" />
    </template>
  </Popover>
</template>

<script setup>
import FormFieldPickerList from './FormFieldPickerList.vue'
import { BottomSheet, Button, Popover } from 'frappe-ui'
import { ref } from 'vue'

/* Add field: a popover under the button, or a sheet on a phone. */
defineProps({
  // fields that can go on the form: { key, label, fieldtype, options, isNew, type }
  fields: { type: Array, required: true },
  // "Lead field": what a field of the form's doctype is called
  fieldNoun: { type: String, required: true },
  phone: { type: Boolean, default: false },
})
const emit = defineEmits(['pick'])

const open = ref(false)

function pick(choice) {
  open.value = false
  emit('pick', choice)
}
</script>
