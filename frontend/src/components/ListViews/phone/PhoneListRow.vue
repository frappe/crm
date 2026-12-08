<!-- One phone row's content: avatar, title, two columns on one line, then status and time. -->
<template>
  <span
    v-if="selected !== null"
    class="pointer-events-none flex w-4 shrink-0 justify-center"
  >
    <Checkbox :modelValue="selected" tabindex="-1" aria-hidden="true" />
  </span>
  <Avatar
    v-if="imageField"
    :image="row[imageField]"
    :label="getPhoneTitle(row, parts)"
    size="xl"
  />
  <div class="flex min-w-0 flex-1 flex-col gap-1">
    <span class="truncate text-base-medium text-ink-gray-9">{{ title }}</span>
    <span v-if="line" class="truncate text-sm text-ink-gray-6">{{ line }}</span>
  </div>
  <div
    v-if="status || time"
    class="flex max-w-[6.5rem] shrink-0 flex-col items-end gap-1"
  >
    <Badge
      v-if="status"
      :label="__(status.label)"
      :theme="status.theme"
      variant="subtle"
      class="max-w-full"
    >
      <template v-if="status.color" #prefix>
        <IndicatorIcon
          class="-mx-1 shrink-0"
          v-bind="getStatusDotProps(status.color)"
        />
      </template>
    </Badge>
    <span v-if="time" class="whitespace-nowrap text-xs text-ink-gray-5">
      {{ time }}
    </span>
  </div>
</template>

<script setup>
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { getStatusDotProps } from '@/composables/useRecordStatus'
import { timestampCell } from '@/composables/useTimelinePreferences'
import {
  getFormattedText,
  getPhoneLine,
  getPhoneStatus,
  getPhoneTitle,
} from '@/utils/genericListPhone'
import { Avatar, Badge, Checkbox } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  row: { type: Object, required: true },
  // getPhoneRowParts' title, line, status and time columns
  parts: { type: Object, required: true },
  // linkTitles, meta and formatters, as getCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  // the field the groups split by; showing it again would repeat the header
  groupByField: { type: String, default: '' },
  // true or false while selecting, else null
  selected: { type: Boolean, default: null },
  // a list script's columns: a `format` changes the text a value shows
  scriptColumns: { type: Array, default: () => [] },
})

const imageField = computed(() => props.cellOptions.meta?.image_field)
const title = computed(() =>
  getPhoneTitle(props.row, props.parts, props.scriptColumns),
)
const line = computed(() => {
  const columns = props.parts.line.filter((c) => c.key !== props.groupByField)
  return getPhoneLine(
    props.row,
    columns,
    props.cellOptions,
    props.scriptColumns,
  )
})
const status = computed(() => {
  const column = props.parts.status
  if (column?.key === props.groupByField) return null
  return getPhoneStatus(
    props.row,
    column,
    props.cellOptions,
    props.scriptColumns,
  )
})
const time = computed(() => {
  const key = props.parts.time?.key
  const text = key && getFormattedText(props.scriptColumns, key, props.row)
  if (text != null) return text
  const value = key && props.row[key]
  return value ? timestampCell(value).timeAgo : ''
})
</script>
