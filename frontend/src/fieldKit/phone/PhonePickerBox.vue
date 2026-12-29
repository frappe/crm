<!-- A phone picker's field in a form: the label, the value with a chevron that opens its
     sheet, then the error or the description, as the kit's controls draw them. -->
<template>
  <div class="flex flex-col gap-1.5">
    <FormLabel v-if="label" :id="id" :label="label" :required="required" />
    <div class="flex min-w-0 items-center gap-1">
      <button
        :id="id"
        type="button"
        class="flex min-h-7 w-full min-w-0 items-center gap-2 rounded-4 bg-surface-gray-2 px-2 py-1 text-left text-base hover:bg-surface-gray-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3 disabled:cursor-not-allowed disabled:bg-surface-gray-1"
        :class="{ 'ring-1 ring-outline-red-3': errorText }"
        :disabled="disabled"
        aria-haspopup="dialog"
        :aria-expanded="expanded"
        :aria-invalid="errorText ? true : undefined"
        @click="emit('open')"
      >
        <slot name="prefix" />
        <span
          class="min-w-0 flex-1 truncate"
          :class="display && !disabled ? 'text-ink-gray-8' : 'text-ink-gray-4'"
        >
          {{ display || placeholder || __('Select') }}
        </span>
        <span
          class="lucide-chevron-down size-4 shrink-0"
          :class="disabled ? 'text-ink-gray-4' : 'text-ink-gray-5'"
          aria-hidden="true"
        />
      </button>
      <slot name="after" />
    </div>
    <ErrorMessage v-if="errorText" :message="errorText" />
    <FieldDescription v-else-if="description" :html="description" />
  </div>
</template>

<script setup>
import { FieldDescription } from '@framework/ui/fields'
import { ErrorMessage, FormLabel } from 'frappe-ui'
import { computed, useId } from 'vue'

const props = defineProps({
  label: { type: String, default: '' },
  required: { type: Boolean, default: false },
  /** HTML, as a DocField's description. */
  description: { type: String, default: '' },
  error: { type: [String, Array], default: undefined },
  display: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  expanded: { type: Boolean, default: false },
})

const emit = defineEmits(['open'])

const id = useId()
const errorText = computed(() => [props.error ?? []].flat().join(' '))
</script>
