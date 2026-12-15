<!-- One doctype in the Connections section: its label and count. A click opens a peek under
     the row, over the panel; on hover a + takes the count's slot. A capped count ("1,000+")
     in the peek asks for the exact count when clicked. -->
<template>
  <!-- a right-click: the row's + and its peek's View all -->
  <ActionContextMenu :groups="menuGroups">
    <Popover
      :open="open"
      trigger="manual"
      matchTriggerWidth
      @update:open="(value) => emit('update:open', value)"
    >
      <template #trigger>
        <div
          class="group/row relative flex min-w-0 grow items-center rounded-4 hover:bg-surface-gray-2 has-[:focus-visible]:bg-surface-gray-2"
          :class="{ 'bg-surface-gray-2': open }"
        >
          <button
            type="button"
            class="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-4 pl-2 pr-1 text-left focus-visible:outline-none"
            :class="{ '[@media(hover:none)]:pr-9': canCreate }"
            :aria-expanded="open"
            @click="emit('update:open', !open)"
          >
            <span
              class="min-w-0 flex-1 truncate text-base"
              :class="count ? 'text-ink-gray-8' : 'text-ink-gray-5'"
            >
              {{ label }}
            </span>
            <span
              class="min-w-7 shrink-0 whitespace-nowrap text-center text-sm text-ink-gray-6"
              :class="{
                'group-hover/row:opacity-0 group-has-[:focus-visible]/row:opacity-0 [@media(hover:none)]:!opacity-100':
                  canCreate,
              }"
            >
              {{ count ? countLabel : '' }}
            </span>
          </button>
          <button
            v-if="canCreate"
            type="button"
            class="absolute right-1 top-1 flex size-7 items-center justify-center rounded-3 text-ink-gray-7 opacity-0 hover:bg-surface-gray-3 hover:text-ink-gray-9 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-outline-gray-3 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100"
            :aria-label="newLabel"
            :title="newLabel"
            @click="create"
          >
            <span class="lucide-plus size-4" aria-hidden="true" />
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
          <Tooltip v-if="row.countCapped" :text="__('Count all')">
            <button
              type="button"
              class="rounded-1 text-sm text-ink-gray-5 underline decoration-dotted underline-offset-[3px] hover:text-ink-gray-8"
              @click="emit('countAll')"
            >
              {{ countLabel }}
            </button>
          </Tooltip>
          <span v-else class="text-sm text-ink-gray-5">{{ countLabel }}</span>
          <span class="flex-1" />
          <Button
            v-if="canCreate"
            variant="ghost"
            size="sm"
            iconLeft="lucide-plus"
            :label="__('New')"
            @click="create"
          />
          <Button
            v-if="count"
            variant="ghost"
            size="sm"
            iconRight="lucide-arrow-up-right"
            :label="viewAllLabel"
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
        <p v-if="!count" class="px-2 pb-1.5 pt-0.5 text-sm text-ink-gray-5">
          {{ __('Nothing linked yet') }}
        </p>
      </div>
    </Popover>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { groupsOf } from '@/components/ContextMenu/recordMenu'
import { prettyDate } from '@/utils'
import { getCountLabel, getPeekRecords } from '@/utils/connections'
import { getDoctypeLabel, getDoctypeNoun } from '@/utils/doctypeRoutes'
import { Button, Popover, Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** A getConnectionRows row. */
  row: { type: Object, required: true },
  /** This record's title: a record titled the same shows its name. */
  recordTitle: { type: String, required: true },
  open: { type: Boolean, default: false },
})

const emit = defineEmits(['update:open', 'create', 'viewAll', 'countAll'])

const label = computed(() => getDoctypeLabel(props.row.doctype))
const count = computed(() => props.row.count)
const countLabel = computed(() => getCountLabel(props.row))
const canCreate = computed(() => Boolean(props.row.link))
const newLabel = computed(() =>
  __('New {0}', [getDoctypeNoun(props.row.doctype)]),
)
const peekRecords = computed(() =>
  getPeekRecords(props.row.records, props.recordTitle),
)

function create() {
  emit('update:open', false)
  emit('create')
}

function viewAll() {
  emit('update:open', false)
  emit('viewAll')
}

const viewAllLabel = __('View all')
const menuGroups = computed(() =>
  groupsOf([
    canCreate.value && {
      label: newLabel.value,
      icon: 'lucide-plus',
      onClick: create,
    },
    count.value && {
      label: viewAllLabel,
      icon: 'lucide-arrow-up-right',
      onClick: viewAll,
    },
  ]),
)
</script>
