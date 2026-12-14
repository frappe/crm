<!-- One of a field's three conditions, or a section's Visible, as one control: a Combobox you type in, listing Always / Never, ready sentences ("Status is Won") and "Custom condition…", which opens the row editor in a Popover. A set condition reads "If Status is Won" and shows an edit button beside it; text the rows cannot read shows as written, in mono. Required and Read-only fold in their switch: Always turns it on and keeps the saved text, Never clears both, a sentence turns it off. A section's Visible folds in `hidden` the same way, with Never as the switch's pick. -->
<template>
  <Popover
    v-model:open="isEditing"
    trigger="manual"
    side="bottom"
    align="end"
    :offset="6"
  >
    <template #trigger>
      <div class="flex w-full min-w-0 items-center gap-1">
        <!-- the text, not `disabled`: a disabled Tooltip draws another tree and the input would remount -->
        <Tooltip :text="isSet ? said.text : ''">
          <div class="min-w-0 flex-1" @focusin="selectText">
            <Combobox
              v-model:open="isListOpen"
              :modelValue="value"
              :options="options"
              size="md"
              class="w-full"
              :class="said.kind === 'code' && '[&_input]:font-mono'"
              :disabled="disabled"
              :emptyText="__('No condition matches')"
              @update:modelValue="pick"
            >
              <template
                v-if="said.kind === 'rules' || said.kind === 'code'"
                #prefix
              >
                <span
                  v-if="said.kind === 'code'"
                  class="lucide-code size-4 shrink-0 text-ink-gray-5"
                  aria-hidden="true"
                />
                <span v-else class="shrink-0 text-base text-ink-gray-5">
                  {{ __('If') }}
                </span>
              </template>
            </Combobox>
          </div>
        </Tooltip>
        <Tooltip v-if="isSet" :text="editItem.label">
          <Button
            variant="ghost"
            size="md"
            :icon="editItem.icon"
            :aria-label="editItem.label"
            :disabled="disabled"
            @click="startEditing"
          />
        </Tooltip>
      </div>
    </template>
    <div class="p-3">
      <ConditionEditor
        :modelValue="text"
        :title="kind.title"
        :subject="subject || field.label || field.fieldname"
        :fields="fields"
        :ownFieldname="field.fieldname"
        @update:modelValue="(next) => emit('change', kind.textKey, next)"
      />
    </div>
  </Popover>
</template>

<script setup>
import { Button, Combobox, Popover, Tooltip } from 'frappe-ui'
import { computed, ref } from 'vue'
import ConditionEditor from './ConditionEditor.vue'
import {
  EMPTY,
  getPickChanges,
  getSentences,
  getSwitch,
} from './conditionPresets'
import { sayCondition } from './conditionText'
import { getValueTitle } from './conditionValues'

const props = defineProps({
  /** The field (or section) whose condition this is, as the dialog's state holds it. */
  field: { type: Object, required: true },
  /** One of getConditionKinds() (Visible, Required or Read-only), or getSectionVisibleKind(). */
  kind: { type: Object, required: true },
  /** What the condition is of, in the editor's title; the field's label when empty. */
  subject: { type: String, default: '' },
  /** The doctype's fields by fieldname. */
  fields: { type: Object, required: true },
  /** The status field's values, listed before any typing. */
  statusValues: { type: Array, default: () => [] },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['change'])

const isListOpen = ref(false)
const isEditing = ref(false)

const text = computed(() => props.field[props.kind.textKey] || '')
const switchOf = computed(() => getSwitch(props.kind))
const isOn = computed(
  () =>
    Boolean(props.kind.switchKey) && Boolean(props.field[props.kind.switchKey]),
)
const saved = computed(() =>
  sayCondition(text.value, props.fields, getValueTitle),
)
const said = computed(() =>
  isOn.value ? { kind: 'switch', text: switchOf.value.label } : saved.value,
)
const isSet = computed(
  () => said.value.kind === 'rules' || said.value.kind === 'code',
)
const value = computed(() =>
  isOn.value ? switchOf.value.pick : text.value || EMPTY,
)

function pick(next) {
  if (next === null || next === undefined) return
  const changes = getPickChanges(props.kind, isOn.value, next)
  for (const [key, change] of changes) emit('change', key, change)
}

function startEditing() {
  if (isOn.value) emit('change', props.kind.switchKey, switchOf.value.off)
  isListOpen.value = false
  isEditing.value = true
}

const editItem = computed(() => {
  const isCode = saved.value.kind === 'code'
  return {
    type: 'custom',
    key: 'edit',
    label: isCode
      ? __('Edit code')
      : text.value
        ? __('Edit condition')
        : __('Custom condition'),
    icon: isCode ? 'lucide-code' : 'lucide-sliders-horizontal',
    onClick: startEditing,
  }
})

const sentences = computed(() =>
  getSentences(props.fields, {
    ownFieldname: props.field.fieldname,
    statusValues: props.statusValues,
  }),
)

const options = computed(() => {
  const plain = [{ label: props.kind.empty, value: EMPTY }]
  if (props.kind.switchKey)
    plain.push({ label: switchOf.value.label, value: switchOf.value.pick })
  const listed = [...sentences.value.listed]
  // the saved condition is always a row, so the switch never hides it
  if (text.value && !listed.some((one) => one.value === text.value))
    listed.unshift({ label: saved.value.text, value: text.value })
  const typed = sentences.value.typed
    .filter((one) => one.value !== text.value)
    .map((one) => ({
      type: 'custom',
      key: one.value,
      label: one.label,
      condition: ({ query }) => isFound(one.label, query),
      onClick: () => pick(one.value),
    }))
  const ifGroup = { group: __('If'), options: [...listed, ...typed] }
  // with a condition set its editor is the first row; otherwise Custom condition… ends the list
  const edit = { ...editItem.value, label: `${editItem.value.label}…` }
  if (text.value && !isOn.value) return [edit, ...plain, ifGroup]
  return [...plain, ifGroup, edit]
})

// typing replaces the shown value: "Never" is a label, not a start of a search
function selectText(event) {
  if (event.target.tagName === 'INPUT') event.target.select()
}

function isFound(label, query) {
  const words = query.trim().toLowerCase()
  return words.length > 1 && label.toLowerCase().includes(words)
}
</script>
