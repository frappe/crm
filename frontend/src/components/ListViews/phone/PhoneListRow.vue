<!-- One phone row's content: avatar, title, two columns on one line, then status and time. -->
<template>
  <span
    v-if="selected !== null"
    class="pointer-events-none flex w-4 shrink-0 justify-center"
  >
    <Checkbox :modelValue="selected" tabindex="-1" aria-hidden="true" />
  </span>
  <Avatar v-if="imageField" :image="row[imageField]" :label="title" size="xl" />
  <div class="flex min-w-0 flex-1 flex-col gap-1">
    <span class="truncate text-base-medium text-ink-gray-9">{{ title }}</span>
    <!-- the SLA words stay whole; the other values truncate -->
    <span
      v-if="line || slaText"
      class="flex min-w-0 gap-1 text-sm text-ink-gray-6"
    >
      <span v-if="line" class="truncate">{{ line }}</span>
      <span v-if="slaText" class="shrink-0 whitespace-nowrap">
        {{ line ? `· ${slaText}` : slaText }}
      </span>
    </span>
  </div>
  <div v-if="status || time" class="flex shrink-0 flex-col items-end gap-1">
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
      <template v-else-if="status.icon" #prefix>
        <Icon :icon="status.icon" class="size-3 shrink-0" />
      </template>
    </Badge>
    <span v-if="time" class="whitespace-nowrap text-xs text-ink-gray-5">
      {{ time }}
    </span>
  </div>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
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
  // a list script's (row) => title
  rowTitle: { type: Function, default: null },
})

const imageField = computed(() => props.cellOptions.meta?.image_field)
const title = computed(() =>
  getPhoneTitle(props.row, props.parts, props.scriptColumns, props.rowTitle),
)
const lineColumns = computed(() =>
  props.parts.line.filter((c) => c.key !== props.groupByField),
)
const isSla = (column) => column.key === 'sla_status'
// a grouped list's header already says the group's value
const spare = computed(() =>
  props.parts.spare?.key === props.groupByField ? null : props.parts.spare,
)
const line = computed(() =>
  getPhoneLine(
    props.row,
    lineColumns.value.filter((column) => !isSla(column)),
    props.cellOptions,
    props.scriptColumns,
    { title: title.value, spare: spare.value },
  ),
)
const slaText = computed(() =>
  getPhoneLine(
    props.row,
    lineColumns.value.filter(isSla),
    props.cellOptions,
    props.scriptColumns,
  ),
)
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
