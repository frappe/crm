<template>
  <!-- crm_form.html's form: a server page, so frappe-ui controls at its sizes
       (crm_public_form.css) stand in for its plain inputs -->
  <div class="preview-form flex flex-col">
    <h1
      class="text-[20px] font-semibold leading-[1.3] tracking-[-0.01em] text-ink-gray-9"
      :class="form.description ? 'mb-3.5' : 'mb-[22px]'"
    >
      {{ form.title || __('Contact us') }}
    </h1>
    <p
      v-if="form.description"
      class="mb-[22px] whitespace-pre-wrap text-base leading-normal text-ink-gray-5"
    >
      {{ form.description }}
    </p>
    <section
      v-for="(section, index) in sections"
      :key="section.key"
      class="flex flex-col"
      :class="{ 'mb-5': index < sections.length - 1 }"
    >
      <h2
        v-if="section.label"
        class="mb-3 text-[15px] font-semibold text-ink-gray-9"
        :class="{ 'mt-5': index > 0 }"
      >
        {{ section.label }}
      </h2>
      <div
        class="preview-form-columns grid gap-x-5 gap-y-4"
        :style="{
          gridTemplateColumns: `repeat(${section.columns.length}, minmax(0, 1fr))`,
        }"
      >
        <TransitionGroup
          v-for="(column, columnIndex) in section.columns"
          :key="columnIndex"
          tag="div"
          class="flex min-w-0 flex-col gap-4"
          v-bind="FIELD_IN"
        >
          <div v-for="field in column" :key="field.key">
            <span v-if="field.kind === 'check'" class="flex items-center gap-2">
              <Checkbox size="md" tabindex="-1" />
              <span class="text-base text-ink-gray-8">
                {{ field.label
                }}<span v-if="field.required" class="ms-0.5 text-ink-red-7"
                  >*</span
                >
              </span>
            </span>
            <template v-else>
              <span class="mb-1.5 block text-sm text-ink-gray-5">
                {{ field.label
                }}<span v-if="field.required" class="ms-0.5 text-ink-red-7"
                  >*</span
                >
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
      </div>
    </section>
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
        :label="form.submitLabel || __('Submit')"
        tabindex="-1"
      />
    </div>
  </div>
</template>

<script setup>
import { getFormSections } from './previewForm'
import { Button, Checkbox, Textarea, TextInput } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /**
   * { title, description, submitLabel, sections, fields }: a section is
   * { label, columns: [[field]] }; a field is a label, or { label, fieldtype, reqd }.
   */
  form: { type: Object, required: true },
})

const sections = computed(() => getFormSections(props.form))

const FIELD_IN = {
  enterActiveClass: 'transition duration-300 motion-reduce:transition-none',
  enterFromClass: 'opacity-0 -translate-y-1',
  leaveActiveClass: 'hidden',
}
</script>

<style scoped>
/*
 * As the public page, where columns stack at 520px wide or less: its card
 * leaves 88px less for the form (16 page and 28 card padding a side), and an
 * embed leaves all of it. 432 stacks the 416px embed and keeps the 504px card in columns.
 */
.preview-form {
  container-type: inline-size;
}
@container (max-width: 432px) {
  .preview-form-columns {
    grid-template-columns: minmax(0, 1fr) !important;
  }
}
</style>
