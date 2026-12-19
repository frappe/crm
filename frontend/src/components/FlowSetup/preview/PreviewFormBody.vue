<template>
  <div class="flex flex-col">
    <h1
      class="mb-5 text-[20px] font-semibold leading-[1.3] tracking-[-0.01em] text-ink-gray-9"
    >
      {{ form.title || __('Contact us') }}
    </h1>
    <TransitionGroup tag="div" class="flex flex-col gap-4" v-bind="FIELD_IN">
      <FormControl
        v-for="field in fields"
        :key="field.key"
        :type="field.long ? 'textarea' : 'text'"
        :label="field.label"
        :required="field.required"
        tabindex="-1"
      />
    </TransitionGroup>
    <div class="flex justify-end gap-2 pt-5">
      <Button :label="__('Discard')" tabindex="-1" />
      <Button variant="solid" :label="__('Submit')" tabindex="-1" />
    </div>
  </div>
</template>

<script setup>
import { FormControl, Button } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** { title, fields }: a field is a label, or { label, fieldtype, reqd }. */
  form: { type: Object, required: true },
})

const DEFAULT_FIELDS = ['First Name', 'Last Name', 'Email', 'Organization']
const LONG_TYPES = ['Text', 'Small Text', 'Long Text', 'Text Editor']

const fields = computed(() => {
  const given = props.form.fields?.length
    ? props.form.fields
    : DEFAULT_FIELDS.map((label) => __(label))
  return given.map((field, index) => {
    const entry = typeof field === 'string' ? { label: field } : field
    return {
      key: `${index}-${entry.label}`,
      label: entry.label || __('Untitled'),
      long: LONG_TYPES.includes(entry.fieldtype),
      required: Boolean(entry.reqd ?? entry.required),
    }
  })
})

const FIELD_IN = {
  enterActiveClass: 'transition duration-300 motion-reduce:transition-none',
  enterFromClass: 'opacity-0 -translate-y-1',
  leaveActiveClass: 'hidden',
}
</script>
