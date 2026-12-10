<!-- CallSummary while its call loads: the two parties with the length between
     them, the recording bar and the summary's rows, at the summary's own sizes.
     `record` is the call's list row or its record (getSummaryShape): either
     says whether a recording, a lead or deal, and how many notes and tasks show. -->
<template>
  <div
    class="flex flex-col gap-5"
    :class="part === 'all' && 'pb-1'"
    :aria-label="__('Loading')"
  >
    <div
      v-if="part === 'all'"
      class="grid grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-2.5 pt-1"
    >
      <div
        class="col-start-2 row-start-1 flex w-24 flex-col items-center gap-1 sm:w-36"
      >
        <Skeleton class="my-1 h-3 w-12 rounded" />
        <div class="flex h-4 w-full items-center">
          <Skeleton class="h-px w-full" />
        </div>
        <Skeleton class="my-1 h-3 w-16 rounded" />
      </div>
      <template v-for="i in 2" :key="i">
        <div
          class="row-start-1 flex justify-center"
          :class="i === 2 ? 'col-start-3' : 'col-start-1'"
        >
          <Skeleton class="size-12 rounded-full" />
        </div>
        <div
          class="row-start-2 flex flex-col items-center gap-1"
          :class="i === 2 ? 'col-start-3' : 'col-start-1'"
        >
          <Skeleton class="my-[2.5px] h-3.5 w-24 rounded" />
          <Skeleton class="my-0.5 h-3 w-20 rounded" />
        </div>
      </template>
    </div>
    <div class="flex flex-col gap-2">
      <Skeleton v-if="shape.hasRecording" class="h-9 rounded-4" />
      <div
        class="divide-y divide-outline-gray-1 rounded-4 border border-outline-gray-2"
      >
        <!-- a phone row wraps to two lines, as the summary's do; the
             "not linked" row stays on one -->
        <div
          v-for="row in rows"
          :key="row.key"
          class="flex gap-2.5 px-3"
          :class="row.wraps ? 'items-start py-2.5' : 'h-11 items-center'"
        >
          <Skeleton class="size-4 shrink-0 rounded" />
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <Skeleton class="my-1 h-3.5 rounded" :class="row.width" />
            <Skeleton v-if="row.wraps" class="my-1 h-3.5 w-32 rounded" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { loadTelephony } from '@/composables/telephony'
import { getCallActions } from './callActions'
import { getSummaryShape } from './callColumns'

/**
 * Whether the call's body will have a main button (a phone sheet's footer
 * button), from its list row or record: Call again or back when a call
 * integration is on, else Create Lead for a call with no lead or deal.
 * Until the integrations load (a direct load), a call back is likely.
 */
export function hasPhoneMain(record, { canWrite = true } = {}) {
  const { primary, buttons } = getCallActions({
    call: { type: record?.type, status: record?.status },
    isLinked: getSummaryShape(record).isLinked,
    canCall: isCallOn(),
    canWrite,
  })
  return Boolean(primary || buttons.length)
}

function isCallOn() {
  const data = loadTelephony().data
  return data ? Object.values(data.integrations || {}).some(Boolean) : true
}
</script>

<script setup>
import { isPhone } from '@/composables/phone'
import { Skeleton } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  record: { type: Object, default: null },
  // 'rows': the recording and the rows only, under people a list row drew
  part: { type: String, default: 'all' },
})

const WIDTHS = ['w-48', 'w-64', 'w-56']
const shape = computed(() => getSummaryShape(props.record))
const rows = computed(() => {
  const { isLinked, linkedCount } = shape.value
  return Array.from({ length: 1 + linkedCount }, (_, i) => ({
    key: i,
    width: WIDTHS[i % WIDTHS.length],
    wraps: isPhone.value && (i > 0 || isLinked),
  }))
})
</script>
