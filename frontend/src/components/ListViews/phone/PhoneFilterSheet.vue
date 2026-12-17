<!-- The list's filters at phone width: one card per condition, applied together. -->
<template>
  <SheetDialog v-model:open="open" :title="__('Filter')">
    <div
      v-for="(condition, index) in draft"
      :key="index"
      class="flex flex-col gap-2 rounded-6 border border-outline-gray-1 p-3"
    >
      <div class="flex items-center gap-2">
        <SheetPicker
          class="min-w-0 flex-1"
          :modelValue="condition.fieldname"
          :options="fieldOptions"
          :sheetTitle="__('Field')"
          required
          @update:modelValue="(name) => setField(index, name)"
        />
        <Button
          variant="ghost"
          icon="lucide-x"
          :aria-label="__('Remove filter')"
          @click="draft.splice(index, 1)"
        />
      </div>
      <SheetPicker
        :modelValue="condition.operator"
        :options="operatorsOf(condition)"
        :sheetTitle="__('Condition')"
        required
        @update:modelValue="(operator) => setOperator(index, operator)"
      />
      <SheetPicker
        v-if="valuePicker(condition)"
        v-model="condition.value"
        v-bind="valuePicker(condition)"
        :sheetTitle="condition.field?.label"
      />
      <component
        :is="VALUE_CONTROLS[controlOf(condition).control]"
        v-else
        v-bind="controlOf(condition).props"
        v-model="condition.value"
        class="w-full"
      />
    </div>
    <SheetPicker
      :modelValue="''"
      :options="fieldOptions"
      :sheetTitle="__('Add a filter')"
      @update:modelValue="addFilter"
    >
      <template #target="{ togglePopover }">
        <Button
          class="self-start"
          variant="ghost"
          iconLeft="lucide-plus"
          :label="__('Add a filter')"
          @click="togglePopover"
        />
      </template>
    </SheetPicker>
    <template #actions>
      <div class="flex gap-2">
        <Button
          class="flex-1"
          size="lg"
          :label="__('Clear')"
          @click="apply([])"
        />
        <Button
          class="flex-1"
          size="lg"
          variant="solid"
          :label="__('Apply')"
          @click="apply(draft)"
        />
      </div>
    </template>
  </SheetDialog>
</template>

<script setup>
import SheetPicker from '@/components/Controls/SheetPicker.vue'
import SheetDialog from '@/components/SheetDialog.vue'
import { prefetchLinkTitles } from '@/data/linkTitles'
import { getFilterableFields } from '@framework/ui/components/Filter'
import {
  carryOver,
  conditionFor,
  defaultValueFor,
  getOperators,
} from '@framework/ui/components/Filter/operators'
import { valueControl } from '@framework/ui/components/Filter/valueControl'
import { VALUE_CONTROLS } from '@framework/ui/components/Filter/valueControlComponents'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  fields: { type: Array, default: () => [] },
})

const open = defineModel('open', { type: Boolean, default: false })
// the view's conditions, as the desktop Filter edits them
const conditions = defineModel('conditions', { type: Array, default: () => [] })
// saved Link values show their titles as soon as the sheet opens
watch(conditions, prefetchLinkTitles, { immediate: true })

const draft = ref([])
watch(open, (isOpen) => {
  if (isOpen) draft.value = conditions.value.map((c) => ({ ...c }))
})

const filterFields = computed(() =>
  getFilterableFields(props.fields, props.doctype),
)
const fieldOptions = computed(() =>
  filterFields.value.map((field) => ({
    label: __(field.label),
    value: field.fieldname,
  })),
)

function fieldOf(fieldname) {
  return filterFields.value.find((field) => field.fieldname === fieldname)
}

function operatorsOf(condition) {
  return getOperators(condition.field?.fieldtype ?? '', condition.fieldname)
}

function addFilter(fieldname) {
  const field = fieldOf(fieldname)
  if (field) draft.value.push(conditionFor(field))
}

function setField(index, fieldname) {
  const field = fieldOf(fieldname)
  if (field) draft.value[index] = carryOver(draft.value[index], field)
}

function setOperator(index, operator) {
  const condition = draft.value[index]
  draft.value[index] = {
    ...condition,
    operator,
    value: defaultValueFor(condition.field, operator),
  }
}

// frappe without frappe/frappe#49194 gives no extraOptions: offer @me on a User link here
// (the list query reads it as the session user); drop once CRM's frappe pin has it
const CURRENT_USER = [{ label: '@me', value: '@me' }]

function controlOf(condition) {
  return valueControl(condition, { currentUserOption: true })
}

// a value picked from a list opens a sheet, like every picker on a phone
function valuePicker(condition) {
  const { control, props: controlProps } = controlOf(condition)
  if (control === 'set' || control === 'timespan') {
    return { options: controlProps.options }
  }
  if (control === 'link') {
    const doctype = condition.field.options
    const extraOptions =
      controlProps.extraOptions ?? (doctype === 'User' ? CURRENT_USER : [])
    return { doctype, extraOptions }
  }
  if (control === 'select' && condition.field.fieldtype !== 'Check') {
    return { options: (condition.field.options || '').split('\n') }
  }
  return null
}

function apply(next) {
  conditions.value = next.filter((c) => c.fieldname)
  open.value = false
}
</script>
