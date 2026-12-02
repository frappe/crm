<template>
  <ScrollArea ref="scroller" orientation="both" class="min-h-0 flex-1">
    <FrappeList
      divider="inset"
      :columns="columnTracks(columns)"
      :style="{ paddingInline }"
      class="flex w-max min-w-full flex-col"
    >
      <ListHeader class="sticky top-0 z-20 bg-surface-base">
        <div role="columnheader" />
        <ListHeaderCell
          v-for="column in columns"
          :key="column.fieldname"
          class="min-w-0"
          :class="alignClass(column)"
        >
          {{ column.label }}
        </ListHeaderCell>
      </ListHeader>
      <ListGroup v-for="group in groups" :key="group.group" sticky>
        <template #label>
          <span class="text-ink-gray-5">{{ __(group.label) }}:</span>
          <span v-if="group.group === ' '" class="ms-1 text-ink-gray-4">
            {{ __('Empty') }}
          </span>
          <span v-else class="ms-1 text-ink-gray-8">{{ group.group }}</span>
          <span class="ms-2 text-ink-gray-4">{{ group.rows.length }}</span>
        </template>
        <ListRow
          v-for="row in group.rows"
          :key="row.name"
          :value="row.name"
          :route="rowLink(row)"
        >
          <ListCell class="ps-[calc(0.5rem+1px)]">
            <div
              role="checkbox"
              :aria-checked="isSelected(row.name)"
              :aria-label="__('Select {0}', [row.name])"
              tabindex="0"
              @click.stop.prevent="toggle(row.name)"
              @keydown.enter.stop.prevent="toggle(row.name)"
              @keydown.space.stop.prevent="toggle(row.name)"
            >
              <Checkbox
                :modelValue="isSelected(row.name)"
                class="pointer-events-none"
                tabindex="-1"
                aria-hidden="true"
              />
            </div>
          </ListCell>
          <ListCell
            v-for="column in columns"
            :key="column.fieldname"
            :class="alignClass(column)"
          >
            <slot name="cell" :row="row" :column="column" />
          </ListCell>
        </ListRow>
      </ListGroup>
    </FrappeList>
  </ScrollArea>
</template>

<script setup>
import { columnTracks } from '@framework/ui/experimental/List'
import { Checkbox, ScrollArea } from 'frappe-ui'
import {
  List as FrappeList,
  ListCell,
  ListGroup,
  ListHeader,
  ListHeaderCell,
  ListRow,
} from 'frappe-ui/list'
import { computed, ref } from 'vue'

// The Group by view: @framework/ui's List draws flat rows only, so this lays
// out the same frappe-ui list molecule with a ListGroup per group value.
const props = defineProps({
  groups: { type: Array, required: true },
  columns: { type: Array, required: true },
  rowLink: { type: Function, required: true },
  gutter: { type: String, default: '' },
})

const selection = defineModel('selection', { type: Array, default: () => [] })

const scroller = ref(null)

defineExpose({
  get viewportElement() {
    return scroller.value?.viewportElement ?? null
  },
})

// the row's own inset, as @framework/ui's List sets it
const ROW_PADDING_X = '0.5rem'
const paddingInline = computed(() =>
  props.gutter ? `calc(${props.gutter} - ${ROW_PADDING_X})` : undefined,
)

function isSelected(name) {
  return selection.value.includes(name)
}

function toggle(name) {
  selection.value = isSelected(name)
    ? selection.value.filter((selected) => selected !== name)
    : [...selection.value, name]
}

function alignClass(column) {
  return column.align === 'right' ? 'justify-end' : ''
}
</script>
