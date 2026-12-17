<template>
  <button
    type="button"
    class="relative flex min-h-[52px] w-full shrink-0 items-center gap-2.5 border-b pl-4 pr-3 text-start text-lg active:bg-surface-gray-2"
    @click="open = true"
  >
    <span
      :class="[icon, sla.clock ? sla.tone.text : 'text-ink-gray-5']"
      class="size-4 shrink-0"
      aria-hidden="true"
    />
    <span class="min-w-0 flex-1 truncate text-ink-gray-8">
      {{ sla.clock ? sla.label : __('Status') }}
    </span>
    <span
      class="whitespace-nowrap font-medium"
      :class="sla.clock ? sla.tone.text : 'text-ink-gray-8'"
    >
      {{ sla.clock ? sla.timeText : data.communication_status }}
    </span>
    <span
      class="lucide-chevron-right size-4 shrink-0 text-ink-gray-4"
      aria-hidden="true"
    />
    <span
      v-if="sla.clock"
      class="absolute inset-x-0 -bottom-px h-[3px] bg-surface-gray-2"
      aria-hidden="true"
    >
      <span
        class="block h-full"
        :class="sla.tone.bar"
        :style="{ width: `${sla.clock.fraction * 100}%` }"
      />
    </span>
  </button>
  <BottomSheet
    v-model:open="open"
    :title="sla.clock ? sla.label : __('Status')"
  >
    <div class="flex flex-col gap-2 px-4 pb-8">
      <template v-if="sla.clock">
        <div class="flex items-center justify-between gap-3 text-lg">
          <span class="text-ink-gray-6">{{ sla.deadlineText }}</span>
          <span class="font-medium" :class="sla.tone.text">
            {{ sla.timeText }}
          </span>
        </div>
        <SLATimeBar :sla="sla" />
      </template>
      <p v-if="statusHeading" class="pt-3 text-p-base text-ink-gray-5">
        {{ statusHeading }}
      </p>
      <div class="flex flex-col">
        <button
          v-for="pick in sla.picks"
          :key="pick.label"
          type="button"
          class="flex min-h-[52px] items-center justify-between border-t border-outline-gray-1 text-start text-lg text-ink-gray-8"
          @click="choose(pick)"
        >
          {{ pick.label }}
          <span
            v-if="pick.selected"
            class="lucide-check size-4 shrink-0 text-ink-gray-7"
            aria-hidden="true"
          />
        </button>
      </div>
      <p class="text-p-base text-ink-gray-5">{{ sla.footerText }}</p>
    </div>
  </BottomSheet>
</template>
<script setup>
import SLATimeBar from '@/components/SLATimeBar.vue'
import { useBackClose } from '@/composables/phone'
import { useSlaStatus } from '@/composables/slaStatus'
import { BottomSheet } from 'frappe-ui'
import { computed, ref } from 'vue'

/** The phone's SLA glance row: the clock at a glance; tap for the time bar and the status picks. */
const data = defineModel({ type: Object, default: () => ({}) })
const emit = defineEmits(['updateField'])

const sla = useSlaStatus(data, (status) =>
  emit('updateField', 'communication_status', status),
)
const open = ref(false)

useBackClose(
  () => open.value,
  () => (open.value = false),
)

const icon = computed(() =>
  ['met', 'late'].includes(sla.clock?.state)
    ? 'lucide-circle-check'
    : 'lucide-clock',
)

const statusHeading = computed(() => {
  if (!sla.source) return sla.clock ? __('Status') : ''

  if (sla.source.isByHand)
    return __('Status · set by hand by {0}, until the next message', [
      sla.source.userName,
    ])
  return __('Status · set automatically')
})

function choose(pick) {
  pick.onClick()
  open.value = false
}
</script>
