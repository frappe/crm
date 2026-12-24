<!-- The SLA status of a list row: the record page's icon and words, the deadline in the tooltip. -->
<template>
  <Tooltip :text="clock ? getSlaDueText(clock) : ''" :disabled="!clock">
    <div class="flex min-w-0 items-center gap-1.5">
      <SLAIcon
        :state="getSlaIconState(record, clock)"
        :fraction="clock?.fraction"
      />
      <span class="truncate text-base text-ink-gray-7">
        {{ clock ? getSlaTimeText(clock) : __(record.sla_status) }}
      </span>
    </div>
  </Tooltip>
</template>

<script setup>
import SLAIcon from '@/components/SLAIcon.vue'
import { getSlaDueText, getSlaIconState } from '@/composables/slaStatus'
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
</script>
