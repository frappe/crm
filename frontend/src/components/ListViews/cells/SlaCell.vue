<!-- The SLA status of a list row: the clock's dot and the record page's words, the deadline in the tooltip. -->
<template>
  <Tooltip v-if="clock" :text="getSlaDueText(clock)">
    <div class="flex min-w-0 items-center gap-1.5">
      <IndicatorIcon class="shrink-0" v-bind="dot" />
      <span class="truncate text-base text-ink-gray-7">
        {{ getSlaTimeText(clock) }}
      </span>
    </div>
  </Tooltip>
  <div v-else class="truncate text-base text-ink-gray-7">
    {{ __(record.sla_status) }}
  </div>
</template>

<script setup>
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { SLA_TONES, getSlaDueText } from '@/composables/slaStatus'
import { getStatusDotProps } from '@/composables/useRecordStatus'
import { getSlaClock, getSlaTimeText } from '@/utils/slaClock'
import { useNow } from '@vueuse/core'
import { dayjsLocal, Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  // the row, with the SLA fields getSlaClock reads
  record: { type: Object, required: true },
})

const now = useNow({ interval: 30 * 1000 })
const parse = (value) => dayjsLocal(value).toDate()

// a status with no deadline, such as one set by hand, shows its words
const clock = computed(() => getSlaClock(props.record, now.value, parse))
const dot = computed(() =>
  getStatusDotProps(SLA_TONES[clock.value.state].color),
)
</script>
