<!-- The Breakdown dialog's setup, inline above the table: the fields to group by, the
     values to show, and totals. Each pick applies at once; there is no Apply. -->
<template>
  <!-- one line: Group by, Show, then totals at the end; it wraps when it runs out of
       room, and on a phone each part takes its own line with its label above -->
  <div ref="setupLine" class="flex flex-wrap items-center gap-x-6 gap-y-3">
    <div :class="part">
      <span class="text-p-base text-ink-gray-5">{{ __('Group by') }}</span>
      <div class="flex flex-wrap items-center gap-2">
        <div
          v-for="(fieldname, i) in fields"
          :key="`field-${i}`"
          class="group relative"
        >
          <Combobox
            class="w-44"
            :modelValue="fieldname || null"
            :options="fieldOptions(fieldname)"
            :placeholder="__('Pick a field')"
            openOnFocus
            @update:modelValue="(value) => setField(i, value)"
          />
          <Button
            v-if="fields.length > 1"
            v-bind="removeButton"
            @click="removeField(i)"
          />
        </div>
        <Button
          v-if="fields.every(Boolean)"
          variant="ghost"
          icon="lucide-plus"
          :tooltip="__('Group by another field')"
          :aria-label="__('Group by another field')"
          @click="fields.push('')"
        />
      </div>
    </div>
    <div :class="part">
      <span class="text-p-base text-ink-gray-5">{{ __('Show') }}</span>
      <div class="flex flex-wrap items-center gap-2">
        <div
          v-for="(key, i) in aggregates"
          :key="`aggregate-${i}`"
          class="group relative"
        >
          <DropdownSheet
            :options="aggregateMenu(i)"
            :title="__('Show')"
            align="start"
          >
            <Button variant="subtle" class="w-52 !justify-between">
              <span class="truncate">{{ aggregateLabel(key) }}</span>
              <template #suffix>
                <span
                  class="lucide-chevron-down size-4 shrink-0 text-ink-gray-5"
                  aria-hidden="true"
                />
              </template>
            </Button>
          </DropdownSheet>
          <Button
            v-if="aggregates.length > 1"
            v-bind="removeButton"
            @click="removeAggregate(i)"
          />
        </div>
        <DropdownSheet
          v-if="aggregateMenu(aggregates.length).length"
          :options="aggregateMenu(aggregates.length)"
          :title="__('Show another value')"
          align="start"
        >
          <Button
            variant="ghost"
            icon="lucide-plus"
            :tooltip="__('Show another value')"
            :aria-label="__('Show another value')"
          />
        </DropdownSheet>
      </div>
    </div>
    <div
      class="flex w-full items-center justify-between gap-6 sm:ml-auto sm:w-auto"
    >
      <div class="flex items-center gap-1.5 text-p-base text-ink-gray-5">
        <span class="lucide-filter size-4 shrink-0" aria-hidden="true" />
        <span>{{ note }}</span>
        <Button
          v-if="canClearFilters"
          variant="ghost"
          icon="lucide-x"
          class="!size-6"
          :tooltip="__('Clear filters')"
          :aria-label="__('Clear filters')"
          @click="emit('clearFilters')"
        />
      </div>
      <div class="flex items-center gap-2">
        <Switch
          v-model="showTotals"
          :label="__('Totals')"
          @update:modelValue="save"
        />
        <slot name="actions" />
      </div>
    </div>
  </div>
</template>

<script setup>
import {
  AGGREGATE_FUNCTIONS,
  getAggregateFields,
  getGroupByFields,
} from '@framework/ui/components/GroupBy'
import { useDoctypeMeta } from '@framework/ui/composables/useDoctypeMeta'
import DropdownSheet from '@/components/DropdownSheet.vue'
import { getAggregateLabel, getAggregateMenu } from '@/utils/groupSummary'
import { Combobox, Switch } from 'frappe-ui'
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The view's grouping, or null before a field is picked. */
  settings: { type: Object, default: null },
  exclude: { type: Array, default: () => [] },
  /** Which records it counts, as "2 filters from the list". */
  note: { type: String, default: '' },
  /** Shows a × after the note that asks to clear the list's filters. */
  canClearFilters: { type: Boolean, default: false },
})

const emit = defineEmits(['update:settings', 'clearFilters'])

const { meta } = useDoctypeMeta(() => props.doctype)
const metaFields = computed(() => meta.value?.fields || [])

// the rows as shown; a row added with + stays blank until a pick
const fields = ref([''])
const aggregates = ref([])
const showTotals = ref(false)

// "count" or "sum:deal_value", one key per aggregate
const toKey = (a) =>
  a.function === 'count' ? 'count' : `${a.function}:${a.fieldname}`
function fromKey(key) {
  const [fn, fieldname] = key.split(':')
  return fn === 'count' ? { function: 'count' } : { function: fn, fieldname }
}

// a save comes back as new settings; keep blank rows unless the picks differ
watch(
  () => props.settings,
  (settings) => {
    const picked = settings?.fields || []
    if (!sameList(picked, fields.value.filter(Boolean))) {
      fields.value = picked.length ? [...picked] : ['']
    }
    const keys = (settings?.aggregates || [{ function: 'count' }]).map(toKey)
    if (!sameList(keys, aggregates.value)) {
      aggregates.value = keys
    }
    showTotals.value = Boolean(settings?.showTotals)
  },
  { immediate: true },
)

function sameList(a, b) {
  return a.length === b.length && a.every((value, i) => value === b[i])
}

function save() {
  const picked = fields.value.filter(Boolean)
  if (!picked.length) return
  emit('update:settings', {
    ...props.settings,
    fields: picked,
    aggregates: aggregates.value.map(fromKey),
    showTotals: showTotals.value || undefined,
  })
}

function setField(i, value) {
  fields.value[i] = value || ''
  save()
}

function removeField(i) {
  fields.value.splice(i, 1)
  save()
}

function setAggregate(i, key) {
  aggregates.value[i] = key
  save()
}

function removeAggregate(i) {
  aggregates.value.splice(i, 1)
  save()
}

const byLabel = (a, b) => a.label.localeCompare(b.label)

const part =
  'flex w-full flex-col gap-1.5 sm:w-auto sm:flex-row sm:items-center sm:gap-2'

// over the picker's chevron, shown on hover or focus, so a row never shifts the line
const removeButton = {
  variant: 'subtle',
  icon: 'lucide-x',
  'aria-label': __('Remove'),
  class:
    'pointer-events-none absolute right-0.5 top-0.5 !size-6 opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100',
}

// a field already grouped on is offered only in its own row
function fieldOptions(current) {
  return getGroupByFields(metaFields.value, props.exclude)
    .filter(
      (f) => f.fieldname === current || !fields.value.includes(f.fieldname),
    )
    .map((f) => ({ label: __(f.label), value: f.fieldname }))
    .sort(byLabel)
}

// each function with the fields it applies to; Count needs none
const aggregateFunctions = computed(() =>
  AGGREGATE_FUNCTIONS.map((fn) => ({
    ...fn,
    fields: getAggregateFields(metaFields.value, fn.value, props.exclude),
  })),
)

const aggregateLabel = (key) => getAggregateLabel(aggregateFunctions.value, key)

// row i's menu; at the end of the list it adds a row
function aggregateMenu(i) {
  return getAggregateMenu(aggregateFunctions.value, {
    current: aggregates.value[i],
    taken: aggregates.value.filter((_, j) => j !== i),
    onPick: (key) => setAggregate(i, key),
  })
}

// with nothing grouped yet, the first pick is the next step
// (after the dialog's own focus lands on its close button)
const setupLine = useTemplateRef('setupLine')
onMounted(() => {
  if (props.settings) return
  setTimeout(() => setupLine.value?.querySelector('input')?.focus(), 250)
})
</script>
