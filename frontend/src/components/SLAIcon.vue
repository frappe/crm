<template>
  <SLARing
    v-if="state === 'waiting'"
    :fraction="fraction"
    :class="SLA_TONES.waiting.text"
  />
  <span
    v-else-if="state"
    class="size-4 shrink-0"
    :class="[ICONS[state], SLA_TONES[state].text]"
    aria-hidden="true"
  />
  <span v-else class="size-4 shrink-0" aria-hidden="true" />
</template>
<script setup>
import SLARing from '@/components/SLARing.vue'
import { SLA_TONES } from '@/composables/slaStatus'

/** An SLA clock's icon: a ring that fills while it runs, an alert when overdue, a check once met, a cross once missed. */
defineProps({
  /** getSlaIconState's: waiting, overdue, met or late; none keeps the icon's space empty. */
  state: { type: String, default: '' },
  fraction: { type: Number, default: 0 },
})

const ICONS = {
  overdue: 'lucide-clock-alert',
  met: 'lucide-circle-check',
  late: 'lucide-circle-x',
}
</script>
