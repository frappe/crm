<!-- A Link field's Link filters (or an Attachment Gallery's, on File), as ConditionControl shows a condition: a Combobox reading "None" or the filters in words ("Status is Won"), and "Add filters…" or an edit button that opens the rows (ConditionRows, joined by "and") on the linked doctype's fields in a Popover. Each change writes Frappe's JSON at once (linkFilters.js). Filters the rows cannot show stay as they are, with Remove filters. -->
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
          <div class="min-w-0 flex-1">
            <Combobox
              :modelValue="isSet ? stored : EMPTY"
              :options="options"
              size="md"
              class="w-full"
              :disabled="disabled || !fields"
              @update:modelValue="pick"
            />
          </div>
        </Tooltip>
        <Tooltip v-if="isSet" :text="editItem.label">
          <Button
            variant="ghost"
            size="md"
            :icon="editItem.icon"
            :aria-label="editItem.label"
            :disabled="disabled || !fields"
            @click="startEditing"
          />
        </Tooltip>
      </div>
    </template>
    <div class="flex w-[38rem] flex-col p-3">
      <div class="flex h-10 items-center gap-2">
        <span class="text-base-semibold text-ink-gray-9">
          {{ title || __('Link filters') }}
        </span>
        <span class="min-w-0 truncate text-base text-ink-gray-5">
          {{ __(doctype) }}
        </span>
      </div>
      <ConditionRows
        v-if="read"
        :condition="read"
        :fields="fields"
        :canOr="false"
        @change="({ rows }) => write(writeLinkFilters(rows, doctype))"
      />
      <div v-else class="flex h-10 items-center justify-between gap-2">
        <span class="text-base text-ink-gray-6">
          {{ __('Rows can’t show these filters. They stay as they are.') }}
        </span>
        <Button
          variant="ghost"
          :label="__('Remove filters')"
          @click="write('')"
        />
      </div>
    </div>
  </Popover>
</template>

<script setup>
import { Button, Combobox, Popover, Tooltip } from 'frappe-ui'
import { computed, ref } from 'vue'
import { getMeta } from '@/stores/meta'
import ConditionRows from './ConditionRows.vue'
import { EMPTY } from './conditionPresets'
import { getValueTitle } from './conditionValues'
import {
  readLinkFilters,
  sayLinkFilters,
  writeLinkFilters,
} from './linkFilters'

const props = defineProps({
  /** The Link field, as the dialog's state holds it. */
  field: { type: Object, required: true },
  disabled: { type: Boolean, default: false },
  /** The doctype the filters are on, when not the field's options: File for an Attachment Gallery. */
  doctype: { type: String, default: '' },
  title: { type: String, default: '' },
})
const emit = defineEmits(['change'])

const isEditing = ref(false)
const doctype = computed(() => props.doctype || props.field.options)
const meta = computed(() => getMeta(doctype.value).doctypeMeta)
// the linked doctype's fields by fieldname; null until its meta is loaded
const fields = computed(() => {
  const loaded = meta.value.value?.fields
  return loaded && Object.fromEntries(loaded.map((one) => [one.fieldname, one]))
})

const stored = computed(() => {
  const value = props.field.link_filters
  if (!value) return ''
  return typeof value === 'string' ? value : JSON.stringify(value)
})
const read = computed(() => readLinkFilters(stored.value, fields.value || {}))
const said = computed(() =>
  fields.value
    ? sayLinkFilters(stored.value, fields.value, getValueTitle)
    : { kind: stored.value ? 'loading' : 'empty', text: __('Loading…') },
)
const isSet = computed(() => said.value.kind !== 'empty')

const editItem = computed(() => ({
  type: 'custom',
  key: 'edit',
  label: isSet.value ? __('Edit filters') : __('Add filters'),
  icon: 'lucide-sliders-horizontal',
  onClick: startEditing,
}))
const options = computed(() => [
  { label: __('None'), value: EMPTY },
  ...(isSet.value ? [{ label: said.value.text, value: stored.value }] : []),
  { ...editItem.value, label: `${editItem.value.label}…` },
])

function pick(next) {
  if (next === EMPTY && isSet.value) write('')
}
function write(text) {
  emit('change', 'link_filters', text)
}
function startEditing() {
  isEditing.value = true
}
</script>
