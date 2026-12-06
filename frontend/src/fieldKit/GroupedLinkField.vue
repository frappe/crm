<!-- CRM's Link with groups, for a Link whose options CRM orders, such as a Deal's contact: the
     organization's contacts first ("Contacts at <organization>"). The kit's Link has no groups.
     In a panel row the row draws the label and the box; in a form it draws its own label. -->
<template>
  <div :class="panel ? 'contents' : 'space-y-1.5'">
    <FormLabel v-if="!panel" :label="field.label" :required="field.reqd" />
    <Link
      class="select-text"
      :class="{ 'grouped-link': panel }"
      :value="title"
      :doctype="field.options"
      :filters="field.filters"
      :grouping="grouping"
      :placeholder="field.placeholder"
      :disabled="field.readOnly"
      :onCreate="createRecord ? create : undefined"
      @change="pick"
    />
  </div>
</template>

<script setup>
import Link from '@/components/Controls/Link.vue'
import { CreateRecordKey, LinkTitlesKey } from '@framework/ui/FormLayout'
import { FormLabel } from 'frappe-ui'
import { computed, inject } from 'vue'

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: String, default: null },
  grouping: { type: Object, required: true },
  // the panel row's own props; CRM's Link draws its own box
  panel: { type: Boolean, default: false },
  errorId: { type: String, default: undefined },
})

const emit = defineEmits(['update:modelValue', 'change'])

const titles = inject(LinkTitlesKey, null)
const createRecord = inject(CreateRecordKey, null)

const title = computed(() => {
  const value = props.modelValue
  return (value && titles?.value[`${props.field.options}::${value}`]) || value
})

function pick(value) {
  emit('update:modelValue', value)
  emit('change', value)
}

// as the kit's Link does: Create opens the host's Create, and a saved record is picked
async function create(_query, close) {
  close?.()
  const saved = await createRecord.open(props.field.options, { values: {} })
  if (saved) pick(saved.name)
}
</script>

<style scoped>
/* The row's box owns the hover fill and the focus ring, so the Link draws neither. */
.grouped-link :deep(button) {
  gap: 0;
  border-color: transparent;
  background: transparent;
  box-shadow: none;
}

.grouped-link :deep(button > div) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
