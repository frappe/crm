<!-- One doctype in the Connections section: its label and count. A click opens a peek under
     the row, over the panel. -->
<template>
  <Popover
    :open="open"
    trigger="manual"
    matchTriggerWidth
    @update:open="(value) => emit('update:open', value)"
  >
    <template #trigger>
      <div
        class="group/row relative flex items-center rounded-4 hover:bg-surface-gray-2 has-[:focus-visible]:bg-surface-gray-2"
        :class="{ 'bg-surface-gray-2': open }"
      >
        <button
          type="button"
          class="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-4 pl-2 pr-1 text-left focus-visible:outline-none"
          :aria-expanded="open"
          @click="emit('update:open', !open)"
        >
          <span class="min-w-0 flex-1 truncate text-base text-ink-gray-8">
            {{ label }}
          </span>
          <span class="w-7 shrink-0 text-center text-sm text-ink-gray-6">
            {{ count }}
          </span>
        </button>
      </div>
    </template>
    <div
      class="flex flex-col p-1.5"
      style="width: var(--reka-popover-trigger-width)"
    >
      <div class="flex h-8 items-center gap-1.5 pl-2 pr-0.5">
        <span class="truncate text-base font-semibold text-ink-gray-8">
          {{ label }}
        </span>
        <span class="text-sm text-ink-gray-5">{{ count }}</span>
        <span class="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          iconRight="lucide-arrow-up-right"
          :label="__('View all')"
          @click="viewAll"
        />
      </div>
      <RouterLink
        v-for="record in peekRecords"
        :key="record.reference_docname"
        :to="record.route"
        class="flex h-[34px] items-center gap-2 rounded-3 px-2 hover:bg-surface-gray-2 focus-visible:bg-surface-gray-2 focus-visible:outline-none"
        @click="emit('update:open', false)"
      >
        <span class="min-w-0 flex-1 truncate text-base text-ink-gray-8">
          {{ record.label }}
        </span>
        <span class="shrink-0 text-xs text-ink-gray-5">
          {{
            record.status
              ? __(record.status)
              : prettyDate(record.modified, true)
          }}
        </span>
      </RouterLink>
    </div>
  </Popover>
</template>

<script setup>
import { prettyDate } from '@/utils'
import { getPeekRecords } from '@/utils/connections'
import { getDoctypeLabel } from '@/utils/doctypeRoutes'
import { Button, Popover } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** A getConnectionRows row. */
  row: { type: Object, required: true },
  /** This record's title: a record titled the same shows its name. */
  recordTitle: { type: String, required: true },
  open: { type: Boolean, default: false },
})

const emit = defineEmits(['update:open', 'viewAll'])

const label = computed(() => getDoctypeLabel(props.row.doctype))
const count = computed(() => props.row.records.length)
const peekRecords = computed(() =>
  getPeekRecords(props.row.records, props.recordTitle),
)

function viewAll() {
  emit('update:open', false)
  emit('viewAll')
}
</script>
