<template>
  <!-- the SLA as two people-panel rows: its clock, then its status menu; a
       right-click lists the statuses, then Arrange page -->
  <ActionContextMenu :groups="menuGroups">
    <div class="flex min-w-0 grow flex-col gap-2">
      <PeopleRow v-if="sla.clock" :label="sla.label">
        <template #icon>
          <SLAIcon :state="sla.clock.state" :fraction="sla.clock.fraction" />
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
      <PeopleRow :label="statusLabel" icon="lucide-message-square">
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
  </ActionContextMenu>
</template>
<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { groupsOf, useRecordMenu } from '@/components/ContextMenu/recordMenu'
import DropdownSheet from '@/components/DropdownSheet.vue'
import PeopleRow from '@/components/GenericRecord/people/PeopleRow.vue'
import SLAIcon from '@/components/SLAIcon.vue'
import SLASourceMark from '@/components/SLASourceMark.vue'
import { isPhone } from '@/composables/phone'
import { useSlaStatus } from '@/composables/slaStatus'
import { Tooltip } from 'frappe-ui'
import { computed, h } from 'vue'

const data = defineModel({ type: Object, default: () => ({}) })
const emit = defineEmits(['updateField'])

const statusLabel = __('Status')

const sla = useSlaStatus(data, (status) =>
  emit('updateField', 'communication_status', status),
)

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

const menu = useRecordMenu()
const menuGroups = computed(() => {
  if (!menu.isOn()) return []
  const items = sla.picks.map((pick) => ({
    label: pick.label,
    checked: pick.selected,
    onClick: pick.onClick,
  }))
  return groupsOf(
    [{ label: statusLabel, icon: 'lucide-message-square', items }],
    [menu.arrangeItem()],
  )
})
</script>
