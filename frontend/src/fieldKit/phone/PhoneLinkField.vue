<!-- A Link or Dynamic Link in a phone form: CRM's search sheet, with the field's filters and
     sections, the record's title on the value, Create through the host's quick entry and
     the record's page beside it. -->
<template>
  <SheetPicker
    :model-value="modelValue ?? ''"
    :doctype="doctype"
    :filters="field.filters"
    :groups="field.groups"
    :sheet-title="field.label"
    :required="Boolean(field.reqd)"
    :can-create="canCreate"
    @update:model-value="pick"
    @pick="(option) => (picked = option)"
    @create="create"
  >
    <template #target="{ open, togglePopover }">
      <PhonePickerBox
        :label="field.label"
        :required="Boolean(field.reqd)"
        :description="field.description"
        :error="error"
        :display="title"
        :placeholder="field.placeholder"
        :disabled="!doctype"
        :expanded="open"
        @open="togglePopover"
      >
        <template #after>
          <Button
            v-if="href"
            variant="ghost"
            icon="lucide-arrow-up-right"
            :aria-label="__('Open')"
            @click="records.open(doctype, modelValue)"
          />
        </template>
      </PhonePickerBox>
    </template>
    <template #item-prefix="{ item }">
      <slot name="item-prefix" :item="item" />
    </template>
  </SheetPicker>
</template>

<script setup>
import SheetPicker from '@/components/Controls/SheetPicker.vue'
import {
  CreateRecordKey,
  LinkTitlesKey,
  RecordLinkKey,
} from '@framework/ui/FormLayout'
import { DocKey } from '@framework/ui/fields'
import { Button } from 'frappe-ui'
import { computed, inject, shallowRef } from 'vue'
import PhonePickerBox from './PhonePickerBox.vue'

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: String, default: null },
  error: { type: [String, Array], default: undefined },
})

const emit = defineEmits(['update:modelValue', 'change'])

const doc = inject(DocKey, null)
const titles = inject(LinkTitlesKey, null)
const records = inject(RecordLinkKey, null)
const createRecord = inject(CreateRecordKey, null)

// a Dynamic Link's doctype is the value of the field its options name
const doctype = computed(() =>
  props.field.fieldtype === 'Dynamic Link'
    ? doc?.value?.[props.field.options] || ''
    : props.field.options || '',
)

// the option last picked here labels its value until the host has a title for it
const picked = shallowRef(null)
const title = computed(() => {
  const value = props.modelValue
  if (!value) return ''
  const known = titles?.value?.[`${doctype.value}::${value}`]
  return known || (picked.value?.value === value && picked.value.label) || value
})

const href = computed(() =>
  props.modelValue && doctype.value
    ? records?.href(doctype.value, props.modelValue)
    : null,
)

const createRight = createRecord?.useRight(doctype)
const canCreate = computed(() => Boolean(createRight?.value))

function pick(value) {
  emit('update:modelValue', value || null)
  emit('change', value || null)
}

// CRM's quick entry, and a script's own create, take the typed text as it is
async function create(query, close) {
  close()
  const saved = await createRecord.open(doctype.value, { values: query })
  if (saved) pick(saved.name)
}
</script>
