<template>
  <!-- crm_form.html's form: a server page, so frappe-ui controls at its sizes
       (crm_public_form.css) stand in for its plain inputs -->
  <div class="flex flex-col">
    <h1
      class="mb-[22px] text-[20px] font-semibold leading-[1.3] tracking-[-0.01em] text-ink-gray-9"
    >
      {{ form.title || __('Contact us') }}
    </h1>
    <TransitionGroup tag="div" class="flex flex-col gap-4" v-bind="FIELD_IN">
      <div v-for="field in fields" :key="field.key">
        <span v-if="field.kind === 'check'" class="flex items-center gap-2">
          <Checkbox size="md" tabindex="-1" />
          <span class="text-base text-ink-gray-8">
            {{ field.label
            }}<span v-if="field.required" class="ms-0.5 text-ink-red-7">*</span>
          </span>
        </span>
        <template v-else>
          <span class="mb-1.5 block text-sm text-ink-gray-5">
            {{ field.label
            }}<span v-if="field.required" class="ms-0.5 text-ink-red-7">*</span>
          </span>
          <Textarea
            v-if="field.kind === 'long'"
            size="md"
            class="min-h-[68px] w-full"
            tabindex="-1"
          />
          <TextInput
            v-else
            size="md"
            class="w-full"
            :placeholder="field.kind === 'select' ? __('Select…') : ''"
            tabindex="-1"
          >
            <template v-if="field.kind === 'select'" #suffix>
              <span
                class="lucide-chevron-down size-4 text-ink-gray-5"
                aria-hidden="true"
              />
            </template>
          </TextInput>
        </template>
      </div>
    </TransitionGroup>
    <div class="flex justify-end gap-2.5 pt-6">
      <Button
        size="md"
        class="!px-[18px]"
        :label="__('Discard')"
        tabindex="-1"
      />
      <Button
        size="md"
        variant="solid"
        class="!px-[18px]"
        :label="__('Submit')"
        tabindex="-1"
      />
    </div>
  </div>
</template>

<script setup>
import { getFormFields } from './previewForm'
import { Button, Checkbox, Textarea, TextInput } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** { title, fields }: a field is a label, or { label, fieldtype, reqd }. */
  form: { type: Object, required: true },
})

const fields = computed(() => getFormFields(props.form))

const FIELD_IN = {
  enterActiveClass: 'transition duration-300 motion-reduce:transition-none',
  enterFromClass: 'opacity-0 -translate-y-1',
  leaveActiveClass: 'hidden',
}
</script>
