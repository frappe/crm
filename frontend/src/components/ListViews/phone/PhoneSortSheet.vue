<!-- The list's sort at phone width: a direction, then the field to sort by. -->
<template>
  <SheetDialog v-model:open="open" :title="__('Sort')">
    <TabButtons
      :modelValue="direction"
      :options="directions"
      fluid
      @update:modelValue="setDirection"
    />
    <div class="-mx-2 flex flex-col">
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        class="flex items-center gap-3 rounded-4 px-3 py-2.5 text-start text-p-base text-ink-gray-8 hover:bg-surface-gray-2"
        :aria-pressed="option.value === fieldname"
        @click="setField(option.value)"
      >
        <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
        <span
          v-if="option.value === fieldname"
          class="lucide-check size-4 shrink-0 text-ink-gray-7"
          aria-hidden="true"
        />
      </button>
    </div>
  </SheetDialog>
</template>

<script setup>
import SheetDialog from '@/components/SheetDialog.vue'
import { getSortOptions } from '@framework/ui/components/SortBy'
import { TabButtons } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  fields: { type: Array, default: () => [] },
})

const open = defineModel('open', { type: Boolean, default: false })
// [{fieldname, direction}], as the desktop SortBy edits it; the phone sets the first
const sort = defineModel('sort', { type: Array, default: () => [] })

const directions = [
  { label: __('Descending'), value: 'desc' },
  { label: __('Ascending'), value: 'asc' },
]

// the usual sorts, Last Modified and Created On, lead the long field list
const FIRST = ['modified', 'creation']

const options = computed(() =>
  getSortOptions(props.fields)
    .map((option) => ({ ...option, label: __(option.label) }))
    .sort((a, b) => rank(a) - rank(b)),
)

function rank(option) {
  const index = FIRST.indexOf(option.value)
  return index < 0 ? FIRST.length : index
}
const fieldname = computed(() => sort.value[0]?.fieldname || '')
const direction = computed(() => sort.value[0]?.direction || 'desc')

function setDirection(value) {
  if (!fieldname.value) return
  sort.value = [{ fieldname: fieldname.value, direction: value }, ...rest()]
}

// the desktop's later sorts stay after the picked one
function rest(fieldname = '') {
  return sort.value.slice(1).filter((s) => s.fieldname !== fieldname)
}

function setField(value) {
  sort.value = [
    { fieldname: value, direction: direction.value },
    ...rest(value),
  ]
  open.value = false
}
</script>
