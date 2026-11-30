<template>
  <div class="flex flex-1 justify-center pt-[12vh]">
    <div class="flex w-96 flex-col items-center gap-3 text-center">
      <span
        class="lucide-columns-3 size-7.5 text-ink-gray-5"
        aria-hidden="true"
      />
      <div class="flex flex-col items-center gap-1">
        <span class="text-lg-medium text-ink-gray-8">
          {{ __('{0} needs a field to split by', [viewLabel]) }}
        </span>
        <span class="text-p-base text-ink-gray-6">
          {{
            __('{0} has no Select field, so CRM did not pick one.', [
              __(doctype),
            ])
          }}
          {{ __('Pick a Select or Link field.') }}
        </span>
      </div>
      <div class="mt-2 flex w-full items-end gap-2">
        <FormControl
          v-model="fieldname"
          class="flex-1"
          type="select"
          :label="__('Split by')"
          :options="fieldOptions"
        />
        <Button
          variant="solid"
          :label="__('Apply')"
          :disabled="!fieldname"
          @click="emit('pick', fieldname)"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { getSplitFields } from '@/utils/genericList'
import { FormControl } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  fields: { type: Array, default: () => [] },
  viewLabel: { type: String, required: true },
})

const emit = defineEmits(['pick'])

const fieldname = ref('')

const fieldOptions = computed(() => [
  { label: '', value: '' },
  ...getSplitFields(props.fields).map((field) => ({
    label: `${__(field.label)} (${__(field.fieldtype)})`,
    value: field.fieldname,
  })),
])
</script>
