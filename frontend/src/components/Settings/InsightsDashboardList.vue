<template>
  <div class="flex flex-col gap-3 py-3 px-2">
    <div class="flex flex-col">
      <div class="text-p-base-medium text-ink-gray-7 truncate">
        {{ __('Insights Dashboards') }}
      </div>
      <div class="text-p-sm text-ink-gray-5">
        {{
          __(
            'Dashboards people can switch between on the Dashboard page. The starred one opens first.',
          )
        }}
      </div>
    </div>
    <div class="rounded-5 border border-outline-gray-2">
      <TransitionGroup tag="ul" name="row">
        <li
          v-for="row in rows"
          :key="row.dashboard"
          class="flex h-11 items-center gap-2.5 border-b border-outline-gray-1 px-3"
        >
          <Tooltip
            :text="
              row.is_default ? __('Default dashboard') : __('Set as default')
            "
          >
            <button
              type="button"
              class="grid size-5 place-items-center rounded-3"
              :aria-label="
                row.is_default ? __('Default dashboard') : __('Set as default')
              "
              :aria-pressed="!!row.is_default"
              @click="setDefault(row)"
            >
              <svg
                viewBox="0 0 24 24"
                class="size-4 transition-[color,transform] duration-150 active:scale-75"
                :class="
                  row.is_default
                    ? 'star-on text-ink-gray-7'
                    : 'text-ink-gray-3 hover:text-ink-gray-5'
                "
                stroke="currentColor"
                stroke-width="2"
                stroke-linejoin="round"
                :fill="row.is_default ? 'currentColor' : 'none'"
              >
                <path
                  d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"
                />
              </svg>
            </button>
          </Tooltip>
          <div v-if="renaming === row.dashboard" v-focus class="w-56">
            <TextInput
              v-model="draft"
              :aria-label="__('Label')"
              @keydown.enter="commitRename(row)"
              @blur="commitRename(row)"
            />
          </div>
          <button
            v-else
            type="button"
            class="truncate text-left text-base text-ink-gray-8 hover:text-ink-gray-9"
            :title="__('Double-click to rename')"
            @dblclick="startRename(row)"
          >
            {{ row.label || row.dashboard }}
          </button>
          <Badge
            v-if="row.customized_from"
            :label="__('Customized')"
            class="shrink-0"
          />
          <Dropdown :options="rowOptions(row)" align="end">
            <Button
              variant="ghost"
              icon="lucide-more-horizontal"
              class="ml-auto"
              :aria-label="__('Options')"
            />
          </Dropdown>
        </li>
      </TransitionGroup>
      <Link
        doctype="Insights Dashboard v3"
        value=""
        placement="bottom-start"
        @change="addDashboard"
      >
        <template #target="{ togglePopover }">
          <div class="w-full">
            <button
              type="button"
              class="flex h-10 w-full items-center gap-2.5 px-3 text-base text-ink-gray-5 hover:text-ink-gray-8"
              @click="togglePopover"
            >
              <span class="lucide-plus grid size-5 place-items-center" />
              {{ __('Add dashboard') }}
            </button>
          </div>
        </template>
      </Link>
    </div>
  </div>
</template>

<script setup>
import Link from '@/components/Controls/Link.vue'
import { useInsightsDashboards } from '@/composables/useInsightsDashboards'
import { ConfirmDelete } from '@/utils'
import {
  Badge,
  Button,
  call,
  Dropdown,
  TextInput,
  Tooltip,
  toast,
} from 'frappe-ui'
import { ref } from 'vue'

const { rows, editableRows } = useInsightsDashboards()

const confirmingRemove = ref(false)
const renaming = ref(null)
const draft = ref('')

function editRow(row) {
  return editableRows().find((r) => r.dashboard === row.dashboard)
}

async function addDashboard(dashboard) {
  if (!dashboard) return
  if (rows.value.some((row) => row.dashboard === dashboard)) {
    toast.error(__('This dashboard is already added'))
    return
  }
  const doc = await call('frappe.client.get_value', {
    doctype: 'Insights Dashboard v3',
    filters: dashboard,
    fieldname: 'title',
  }).catch(() => null)
  editableRows().push({ dashboard, label: doc?.title || '', is_default: 0 })
}

// a frame later so a closing dropdown's focus restore doesn't steal it
const vFocus = {
  mounted: (el) =>
    requestAnimationFrame(() => {
      const input = el.querySelector('input')
      input?.focus()
      input?.select()
    }),
}

function startRename(row) {
  draft.value = row.label || row.dashboard
  renaming.value = row.dashboard
}

function commitRename(row) {
  if (renaming.value !== row.dashboard) return
  const label = draft.value.trim()
  if (label && label !== row.label) editRow(row).label = label
  renaming.value = null
}

function setDefault(row) {
  for (const r of editableRows())
    r.is_default = r.dashboard === row.dashboard ? 1 : 0
}

function removeRow(row) {
  const all = editableRows()
  all.splice(all.indexOf(editRow(row)), 1)
  if (all.length && !all.some((r) => r.is_default)) all[0].is_default = 1
}

function rowOptions(row) {
  return [
    {
      label: __('Rename'),
      icon: 'lucide-pencil',
      onClick: () => startRename(row),
    },
    {
      label: __('Set as Default'),
      icon: 'lucide-star',
      onClick: () => setDefault(row),
      condition: () => !row.is_default,
    },
    ...ConfirmDelete({
      isConfirmingDelete: confirmingRemove,
      onConfirmDelete: () => removeRow(row),
      label: __('Remove'),
    }),
  ]
}
</script>

<style scoped>
.star-on {
  animation: star-pop 220ms ease;
}
@keyframes star-pop {
  50% {
    transform: scale(1.25);
  }
}
.row-enter-active,
.row-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}
.row-enter-from,
.row-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
@media (prefers-reduced-motion: reduce) {
  .star-on {
    animation: none;
  }
  .row-enter-active,
  .row-leave-active {
    transition: none;
  }
}
</style>
