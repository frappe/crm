<template>
  <div class="flex flex-col gap-6" :class="phone ? 'p-4' : 'p-6'">
    <template v-if="field">
      <div class="flex items-center gap-2" :class="rowHeight">
        <Button
          v-if="!phone"
          variant="ghost"
          icon="lucide-arrow-left"
          :label="__('Back to form')"
          :tooltip="__('Back to form')"
          @click="emit('select', { kind: 'form' })"
        />
        <span
          class="min-w-0 flex-1 truncate text-lg font-semibold text-ink-gray-9"
        >
          {{ field.label.trim() || __('Untitled field') }}
        </span>
        <span class="shrink-0 text-base text-ink-gray-5">
          {{ field.isNew ? __('New field') : fieldNoun }}
        </span>
        <Button
          v-if="phone"
          variant="ghost"
          size="lg"
          icon="lucide-x"
          :label="__('Close')"
          @click="emit('close')"
        />
      </div>
      <TextInput
        :model-value="field.label"
        v-on="{ 'update:modelValue': setOn(field, 'label') }"
        :size="inputSize"
        :label="__('Label')"
        :placeholder="__('Field name')"
      />
      <TextInput
        :model-value="field.description"
        v-on="{ 'update:modelValue': setOn(field, 'description') }"
        :size="inputSize"
        :label="__('Help text')"
        :placeholder="__('Shown under the field')"
      />
      <div class="flex flex-col gap-2">
        <div class="flex items-center gap-3" :class="rowHeight">
          <span class="flex-1 text-base text-ink-gray-7">
            {{ __('Required') }}
          </span>
          <Tooltip :text="requiredHint" :disabled="!isAlwaysRequired(field)">
            <span class="flex">
              <Switch
                :model-value="Boolean(field.reqd) || isAlwaysRequired(field)"
                :disabled="isAlwaysRequired(field)"
                :aria-label="__('Required')"
                @update:model-value="field.reqd = $event"
              />
            </span>
          </Tooltip>
        </div>
        <div class="flex items-center gap-3" :class="rowHeight">
          <span class="flex-1 text-base text-ink-gray-7">{{ __('Type') }}</span>
          <!-- a new field keeps its type once it is made -->
          <Select
            v-if="field.isNew && !field.fieldname"
            v-model="field.type"
            class="w-[120px] shrink-0"
            :size="inputSize"
            :options="typeOptions"
            :aria-label="__('Type')"
          />
          <span v-else class="text-base text-ink-gray-8">
            {{ getTypeLabel(field) }}
          </span>
        </div>
        <div
          v-if="section.columns.length > 1"
          class="flex items-center gap-3"
          :class="rowHeight"
        >
          <span class="flex-1 text-base text-ink-gray-7">
            {{ phone ? __('Column on desktop') : __('Column') }}
          </span>
          <TabButtons
            :model-value="place.column + 1"
            :options="columnOptions(section.columns.length)"
            @update:model-value="setFieldColumn"
          />
        </div>
      </div>
      <!-- a host's own settings (Settings: placeholder, conditions) -->
      <slot name="field-extra" :row="field" :size="inputSize" />
      <div class="flex flex-col items-start gap-1">
        <template v-if="phone">
          <Button
            v-if="place.index > 0"
            variant="ghost"
            size="lg"
            icon-left="lucide-arrow-up"
            :label="__('Move up')"
            @click="moveFieldBy(-1)"
          />
          <Button
            v-if="place.index < column.keys.length - 1"
            variant="ghost"
            size="lg"
            icon-left="lucide-arrow-down"
            :label="__('Move down')"
            @click="moveFieldBy(1)"
          />
        </template>
        <Tooltip :text="lockedHint" :disabled="!field.locked">
          <span class="flex">
            <Button
              variant="ghost"
              theme="red"
              :size="phone ? 'lg' : 'sm'"
              icon-left="lucide-trash-2"
              :label="__('Remove from form')"
              :disabled="field.locked"
              @click="emit('remove', field.key)"
            />
          </span>
        </Tooltip>
      </div>
    </template>

    <template v-else-if="section">
      <div class="flex items-center gap-2" :class="rowHeight">
        <Button
          v-if="!phone"
          variant="ghost"
          icon="lucide-arrow-left"
          :label="__('Back to form')"
          :tooltip="__('Back to form')"
          @click="emit('select', { kind: 'form' })"
        />
        <span
          class="min-w-0 flex-1 truncate text-lg font-semibold text-ink-gray-9"
        >
          {{ section.label.trim() || __('Untitled section') }}
        </span>
        <Button
          v-if="phone"
          variant="ghost"
          size="lg"
          icon="lucide-x"
          :label="__('Close')"
          @click="emit('close')"
        />
      </div>
      <TextInput
        :model-value="section.label"
        v-on="{ 'update:modelValue': setOn(section, 'label') }"
        :size="inputSize"
        :label="__('Title')"
        :placeholder="__('Untitled section')"
      />
      <div class="flex items-center gap-3" :class="rowHeight">
        <span class="flex-1 text-base text-ink-gray-7">
          {{ phone ? __('Columns on desktop') : __('Columns') }}
        </span>
        <TabButtons
          :model-value="section.columns.length"
          :options="columnOptions(maxColumns)"
          @update:model-value="setColumns(section, $event)"
        />
      </div>
      <div class="flex flex-col items-start gap-1">
        <Button
          v-if="sectionIndex > 0"
          variant="ghost"
          :size="phone ? 'lg' : 'sm'"
          icon-left="lucide-arrow-up"
          :label="__('Move up')"
          @click="moveSection(model.sections, sectionIndex, -1)"
        />
        <Button
          v-if="sectionIndex < model.sections.length - 1"
          variant="ghost"
          :size="phone ? 'lg' : 'sm'"
          icon-left="lucide-arrow-down"
          :label="__('Move down')"
          @click="moveSection(model.sections, sectionIndex, 1)"
        />
        <Button
          variant="ghost"
          theme="red"
          :size="phone ? 'lg' : 'sm'"
          icon-left="lucide-trash-2"
          :label="__('Remove section')"
          :disabled="model.sections.length < 2"
          @click="removeThisSection"
        />
      </div>
    </template>

    <template v-else>
      <div class="flex items-center gap-2">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="text-lg font-semibold text-ink-gray-9">
            {{ __('Form') }}
          </span>
          <span class="text-base text-ink-gray-6">
            {{
              phone
                ? __('Tap a field to edit it.')
                : __('Click a field to edit it.')
            }}
          </span>
        </div>
        <Button
          v-if="phone"
          variant="ghost"
          size="lg"
          icon="lucide-x"
          :label="__('Close')"
          @click="emit('close')"
        />
      </div>
      <TextInput
        v-model="model.submitLabel"
        :size="inputSize"
        :label="__('Button label')"
        :placeholder="__('Submit')"
      />
      <div v-if="model.hidden.length" class="flex flex-col gap-2">
        <span class="text-base text-ink-gray-7">{{ __('Hidden values') }}</span>
        <FormHiddenValue
          v-for="hidden in model.hidden"
          :key="hidden.fieldname"
          :field="hidden"
          :size="inputSize"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
import FormHiddenValue from './FormHiddenValue.vue'
import {
  findField,
  moveField,
  moveSection,
  removeSection,
  setColumns,
} from './formLayout'
import {
  NEW_FIELD_TYPES,
  getRow,
  getTypeLabel,
  isAlwaysRequired,
} from './formModel'
import {
  Button,
  Select,
  Switch,
  TabButtons,
  TextInput,
  Tooltip,
} from 'frappe-ui'
import { computed } from 'vue'

/*
 * The editor's settings for what is selected: the form (button label, hidden
 * values), a section (title, columns, order) or a field (label, help text,
 * required, type, column). It changes `model` in place.
 */
// the panel edits the form in place
const model = defineModel('model', { type: Object, required: true })
const props = defineProps({
  // { kind: 'form' | 'section' | 'field', key }
  selection: { type: Object, required: true },
  maxColumns: { type: Number, default: 2 },
  fieldNoun: { type: String, required: true },
  // why a field the doctype requires stays on the form and required
  lockedHint: { type: String, required: true },
  // why a required field that can leave the form (to the hidden values) stays required
  mandatoryHint: { type: String, default: '' },
  // a sheet: 44px rows, a close button, Move up / Move down for fields
  phone: { type: Boolean, default: false },
})
const emit = defineEmits(['select', 'remove', 'close'])

const typeOptions = NEW_FIELD_TYPES.map((type) => ({
  label: type.label(),
  value: type.value,
}))

const requiredHint = computed(() =>
  field.value?.locked ? props.lockedHint : props.mandatoryHint,
)
const rowHeight = computed(() => (props.phone ? 'min-h-11' : 'min-h-8'))
const inputSize = computed(() => (props.phone ? 'lg' : 'md'))

const place = computed(() =>
  props.selection.kind === 'field'
    ? findField(model.value.sections, props.selection.key)
    : null,
)
const field = computed(() =>
  place.value ? getRow(model.value, props.selection.key) : null,
)
const sectionIndex = computed(() => {
  if (place.value) return place.value.section
  return model.value.sections.findIndex(
    (entry) =>
      props.selection.kind === 'section' && entry.key === props.selection.key,
  )
})
const section = computed(() => model.value.sections[sectionIndex.value])
const column = computed(() => section.value?.columns[place.value?.column])

function columnOptions(count) {
  return Array.from({ length: count }, (_, index) => ({
    label: String(index + 1),
    value: index + 1,
  }))
}

/*
 * A text input sends its last value on blur, after the panel may have moved on
 * to another selection: write to the row or section shown when it was drawn.
 */
function setOn(target, key) {
  return (value) => {
    target[key] = value
  }
}

function setFieldColumn(number) {
  moveField(model.value.sections, field.value.key, {
    section: place.value.section,
    column: number - 1,
  })
}

function moveFieldBy(by) {
  moveField(model.value.sections, field.value.key, {
    ...place.value,
    index: place.value.index + by,
  })
}

function removeThisSection() {
  removeSection(model.value.sections, sectionIndex.value)
  emit('select', { kind: 'form' })
}
</script>
