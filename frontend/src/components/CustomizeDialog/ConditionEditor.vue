<!-- The editor a condition opens: Rules (rows of field, operator and value under one "and" / "or") or Code (the text as written). Each change writes the text at once; opening and closing write nothing. Text the rows cannot read opens on Code with Rules off, and is never rewritten. -->
<template>
  <div class="flex w-[38rem] flex-col">
    <div class="flex h-10 items-center gap-2">
      <span class="text-base-semibold text-ink-gray-9">{{ title }}</span>
      <span class="min-w-0 truncate text-base text-ink-gray-5">
        {{ subject }}
      </span>
      <span class="flex-1" />
      <Tooltip :text="isReadable ? '' : unreadableText">
        <div class="shrink-0">
          <TabButtons
            :modelValue="mode"
            :options="modes"
            @update:modelValue="switchMode"
          />
        </div>
      </Tooltip>
    </div>
    <ConditionRows
      v-if="mode === 'rules'"
      :key="rulesKey"
      :condition="readCondition(modelValue, fields) || blankCondition"
      :fields="fields"
      :ownFieldname="ownFieldname"
      @change="
        (condition) => emit('update:modelValue', writeCondition(condition))
      "
    />
    <template v-else>
      <Textarea
        :modelValue="modelValue"
        :rows="3"
        size="md"
        class="font-mono"
        placeholder='eval:doc.status == "Won"'
        @update:modelValue="(text) => emit('update:modelValue', text ?? '')"
      />
      <p
        v-if="!isReadable"
        class="flex h-10 items-center text-base text-ink-gray-6"
      >
        {{ unreadableText }}
      </p>
    </template>
  </div>
</template>

<script setup>
import { TabButtons, Textarea, Tooltip } from 'frappe-ui'
import { computed, ref } from 'vue'
import ConditionRows from './ConditionRows.vue'
import { readCondition, writeCondition } from './conditionText'

const props = defineProps({
  /** The condition text. */
  modelValue: { type: String, default: '' },
  /** "Required", "Visible" or "Read-only". */
  title: { type: String, required: true },
  /** The field the condition is on. */
  subject: { type: String, default: '' },
  /** The doctype's fields by fieldname, as the dialog's state holds them. */
  fields: { type: Object, required: true },
  ownFieldname: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])

const isReadable = computed(
  () => readCondition(props.modelValue, props.fields) !== null,
)
const unreadableText = __(
  'Rows can’t show this condition. It stays as written.',
)
const mode = ref(isReadable.value ? 'rules' : 'code')
const modes = computed(() => [
  { label: __('Rules'), value: 'rules', disabled: !isReadable.value },
  { label: __('Code'), value: 'code' },
])
const blankCondition = { join: 'and', rows: [] }
// the rows start again from the text each time Rules opens
const rulesKey = ref(0)

function switchMode(next) {
  if (next === 'rules' && !isReadable.value) return
  if (next === 'rules') rulesKey.value++
  mode.value = next
}
</script>
