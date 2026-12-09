<template>
  <div class="flex flex-col gap-2 border-b px-4 pb-4 pt-3 sm:px-6 sm:pb-3.5">
    <!-- as tall as the time's line, so the bar sits as far below it as the
         dates do below the bar; the button overhangs the row -->
    <div class="flex items-center justify-between gap-3 max-sm:min-h-11">
      <!-- the time leads; the status is a filled button on the right, so it
           never reads as the section's title -->
      <Tooltip v-if="sla.clock" :text="sla.dueText">
        <span
          class="cursor-default whitespace-nowrap text-base font-medium"
          :class="sla.tone.text"
        >
          {{ sla.timeText }}
        </span>
      </Tooltip>
      <Tooltip :text="statusTooltip" :disabled="isPhone">
        <div class="ms-auto flex sm:-my-1">
          <DropdownSheet
            :options="statusOptions"
            :title="__('Status')"
            align="end"
          >
            <template #default="{ open }">
              <Button
                :label="data.communication_status"
                :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
              >
                <template v-if="sla.source" #prefix>
                  <SLASourceMark :source="sla.source" />
                </template>
              </Button>
            </template>
          </DropdownSheet>
        </div>
      </Tooltip>
    </div>
    <SLATimeBar v-if="sla.clock" :sla="sla" />
  </div>
</template>
<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import SLASourceMark from '@/components/SLASourceMark.vue'
import SLATimeBar from '@/components/SLATimeBar.vue'
import { isPhone } from '@/composables/phone'
import { useSlaStatus } from '@/composables/slaStatus'
import { Tooltip } from 'frappe-ui'
import { computed, h } from 'vue'

const data = defineModel({ type: Object, default: () => ({}) })
const emit = defineEmits(['updateField'])

const sla = useSlaStatus(data, (status) =>
  emit('updateField', 'communication_status', status),
)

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
    textRow(sla.footerText, () =>
      h(
        'p',
        { class: 'whitespace-nowrap px-2 py-1.5 text-p-base text-ink-gray-5' },
        sla.footerText,
      ),
    ),
  ].filter(Boolean)
})
</script>
