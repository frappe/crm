<template>
  <!-- the SLA as two people-panel rows: its clock, then its status menu -->
  <div class="flex flex-col gap-2">
    <PeopleRow v-if="sla.clock" :label="sla.label">
      <template #icon>
        <span
          v-if="icon"
          class="size-4 shrink-0"
          :class="[icon, sla.tone.text]"
          aria-hidden="true"
        />
        <SLARing v-else :fraction="sla.clock.fraction" :class="sla.tone.text" />
      </template>
      <Tooltip :text="clockTooltip">
        <span
          class="cursor-default justify-self-start whitespace-nowrap px-1.5 py-1 text-base font-medium"
          :class="sla.tone.text"
        >
          {{ sla.timeText }}
        </span>
      </Tooltip>
    </PeopleRow>
    <PeopleRow :label="__('Status')" icon="lucide-message-square">
      <Tooltip :text="statusTooltip" :disabled="isPhone">
        <div class="flex min-w-0 justify-self-start">
          <DropdownSheet :options="statusOptions" :title="__('Status')">
            <template #default="{ open }">
              <button
                type="button"
                class="flex w-fit min-w-0 items-center gap-1.5 rounded-4 px-1.5 py-1 text-base text-ink-gray-8 transition hover:bg-surface-gray-2 focus-visible:focus-ring"
              >
                <SLASourceMark v-if="sla.source" :source="sla.source" />
                <span class="truncate">{{ data.communication_status }}</span>
                <span
                  class="size-4 shrink-0 text-ink-gray-5"
                  :class="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
                  aria-hidden="true"
                />
              </button>
            </template>
          </DropdownSheet>
        </div>
      </Tooltip>
    </PeopleRow>
  </div>
</template>
<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import PeopleRow from '@/components/GenericRecord/people/PeopleRow.vue'
import SLARing from '@/components/SLARing.vue'
import SLASourceMark from '@/components/SLASourceMark.vue'
import { isPhone } from '@/composables/phone'
import { useSlaStatus } from '@/composables/slaStatus'
import { Tooltip } from 'frappe-ui'
import { computed, h } from 'vue'

const data = defineModel({ type: Object, default: () => ({}) })
const emit = defineEmits(['updateField'])

const sla = useSlaStatus(data, (status) =>
  emit('updateField', 'communication_status', status),
)

/** A check once we replied, an alert while overdue; the ring while the clock runs. */
const icon = computed(() => {
  const state = sla.clock?.state
  if (state === 'met' || state === 'late') return 'lucide-circle-check'
  if (state === 'overdue') return 'lucide-clock-alert'
  return ''
})

/** What the bar's captions said: what started the clock, then its deadline or reply. */
const clockTooltip = computed(() => `${sla.startText} · ${sla.endText}`)

const statusTooltip = computed(() =>
  sla.setLine ? `${sla.setLine.title}: ${sla.setLine.detail}` : '',
)

/** A menu row that is text, not an action. */
const textRow = (label, render) => ({
  group: label,
  hideLabel: true,
  options: [{ label, disabled: true, slots: { item: render } }],
})

const statusOptions = computed(() => {
  const statuses = sla.picks.map((pick) => ({
    ...pick,
    slots: {
      suffix: ({ selected }) =>
        selected &&
        h('span', {
          class: 'lucide-check size-4 shrink-0 text-ink-gray-7',
          'aria-hidden': 'true',
        }),
    },
  }))
  const setLine = sla.setLine
  return [
    setLine &&
      textRow(setLine.title, () =>
        h('div', { class: 'flex items-start gap-2 px-2 py-1.5 text-p-base' }, [
          h(SLASourceMark, { source: sla.source, class: 'mt-[3px]' }),
          h('div', { class: 'flex min-w-0 flex-col' }, [
            h('span', { class: 'text-ink-gray-8' }, setLine.title),
            h('span', { class: 'text-ink-gray-5' }, setLine.detail),
          ]),
        ]),
      ),
    { group: 'status', hideLabel: true, options: statuses },
  ].filter(Boolean)
})
</script>
