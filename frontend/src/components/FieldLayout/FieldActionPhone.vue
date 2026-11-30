<!-- A field's action on a phone, at the end of its input: open the website, call the number or write an email. -->
<template>
  <button
    v-if="action?.composer"
    type="button"
    class="-mr-1 flex size-6 items-center justify-center rounded-4 text-ink-gray-6 hover:bg-surface-gray-3"
    :aria-label="__(action.label)"
    @click.stop="writeEmail(value.trim())"
  >
    <span :class="action.icon" class="size-4" aria-hidden="true" />
  </button>
  <a
    v-else-if="action"
    :href="action.href"
    target="_blank"
    rel="noopener noreferrer"
    class="-mr-1 flex size-6 items-center justify-center rounded-4 text-ink-gray-6 hover:bg-surface-gray-3"
    :aria-label="__(action.label)"
    @click.stop
  >
    <span :class="action.icon" class="size-4" aria-hidden="true" />
  </a>
</template>

<script setup>
import { getFieldAction } from '@/utils/recordPagePhone'
import { computed, inject } from 'vue'

const props = defineProps({
  field: { type: Object, required: true },
  value: { type: [String, Number], default: '' },
})

// the record page provides its Email composer when the doctype takes email
const writeEmail = inject('writeRecordEmail', null)

const action = computed(() =>
  getFieldAction(props.field, props.value, { canEmail: Boolean(writeEmail) }),
)
</script>
