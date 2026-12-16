<template>
  <div class="flex flex-col">
    <p class="text-p-base text-ink-gray-6">
      {{
        __(
          'Scripts change the {0} page for everyone. When two clash, the top one wins.',
          [noun],
        )
      }}
    </p>
    <div class="mt-5 mb-1 text-p-base-medium text-ink-gray-5">
      {{ __('Site scripts') }}
    </div>
    <div v-if="loading" class="-mx-3 flex flex-col">
      <div v-for="i in 3" :key="i" class="flex h-10 items-center gap-3 px-3">
        <Skeleton class="size-4 rounded-4" />
        <Skeleton class="h-3.5 w-48 rounded-4" />
      </div>
    </div>
    <EmptyState
      v-else-if="!rows.length"
      inline
      class="py-8"
      icon="lucide-code"
      :title="__('No site scripts yet')"
      :description="
        __(
          'A script can move or hide tabs, change fields and add header buttons on every {0} page.',
          [noun],
        )
      "
    />
    <!-- one menu for the list: a row's right-click picks its items before it opens -->
    <ContextMenu v-else :options="menuRow ? getMenu(menuRow) : []">
      <Draggable
        :list="rows"
        item-key="name"
        handle=".drag-handle"
        class="-mx-3 flex flex-col"
        ghost-class="opacity-50"
        @end="onDragEnd"
      >
        <template #item="{ element: row }">
          <div
            class="group flex h-10 cursor-pointer items-center gap-3 rounded-4 px-3 hover:bg-surface-gray-1"
            @click="emit('open', row)"
            @contextmenu="menuRow = row"
          >
            <span
              class="drag-handle lucide-grip-vertical size-4 shrink-0 cursor-grab text-ink-gray-4"
              :aria-label="__('Drag to reorder')"
              @click.stop
            />
            <div class="flex min-w-0 flex-1 items-center gap-2">
              <Tooltip :text="row.summary" :disabled="!row.summary">
                <span
                  class="truncate text-p-base"
                  :class="row.enabled ? 'text-ink-gray-8' : 'text-ink-gray-5'"
                >
                  {{ row.name }}
                </span>
              </Tooltip>
              <Tooltip
                v-for="badge in getBadges(row)"
                :key="badge.label"
                :text="badge.tooltip"
                :disabled="!badge.tooltip"
              >
                <Badge
                  :label="badge.label"
                  :theme="badge.theme"
                  variant="subtle"
                  class="shrink-0"
                />
              </Tooltip>
            </div>
            <Switch
              :modelValue="row.enabled"
              :aria-label="__('Enabled')"
              @click.stop
              @update:modelValue="emit('toggle', row, $event)"
            />
            <Dropdown :options="getMenu(row)" align="end">
              <Button
                variant="ghost"
                icon="lucide-more-horizontal"
                :aria-label="__('More')"
                @click.stop
              />
            </Dropdown>
          </div>
        </template>
      </Draggable>
    </ContextMenu>
    <template v-if="hasRecordFile">
      <div class="mt-3 mb-1 text-p-base-medium text-ink-gray-5">
        {{ __('Built into CRM') }}
      </div>
      <div class="-mx-3 flex h-10 items-center gap-3 px-3">
        <span class="lucide-lock size-4 shrink-0 text-ink-gray-4" />
        <Tooltip :text="__('Runs first, so every site script wins over it.')">
          <span class="truncate text-p-base text-ink-gray-6">
            {{ __("CRM's own {0} page", [noun]) }}
          </span>
        </Tooltip>
        <span class="flex-1" />
        <Button
          variant="ghost"
          :label="__('View')"
          @click="emit('view-file')"
        />
      </div>
    </template>
    <div class="mt-4 flex items-center justify-between gap-3">
      <div
        v-if="orderSaved"
        class="flex items-center gap-1 text-p-base text-ink-gray-6"
        role="status"
      >
        <span>{{ __('Order saved.') }}</span>
        <Button variant="ghost" :label="__('Undo')" @click="emit('undo')" />
      </div>
      <div
        v-else-if="changed"
        class="flex items-center gap-1 text-p-base text-ink-gray-6"
      >
        <span>{{ __('Reload the page to run the changed scripts.') }}</span>
        <Button variant="ghost" :label="__('Reload')" @click="reloadPage" />
      </div>
      <span v-else />
      <div class="flex gap-2">
        <Button
          v-if="canAskFlow"
          variant="subtle"
          iconLeft="lucide-sparkles"
          :label="__('Write with Flow')"
          @click="emit('new-with-flow')"
        />
        <Button
          variant="solid"
          iconLeft="lucide-plus"
          :label="__('New script')"
          @click="emit('new')"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { canAskFlow } from '@/components/FlowChat/askFlow'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import {
  Badge,
  Button,
  ContextMenu,
  Dropdown,
  Skeleton,
  Switch,
  Tooltip,
} from 'frappe-ui'
import { shallowRef } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  noun: { type: String, required: true },
  rows: { type: Array, required: true },
  loading: { type: Boolean, default: false },
  loadErrors: { type: Object, default: () => ({}) },
  hasRecordFile: { type: Boolean, default: false },
  changed: { type: Boolean, default: false },
  orderSaved: { type: Boolean, default: false },
})
const emit = defineEmits([
  'open',
  'new',
  'new-with-flow',
  'toggle',
  'reorder',
  'move',
  'duplicate',
  'delete',
  'view-file',
  'undo',
])

const menuRow = shallowRef(null)

function onDragEnd({ oldIndex, newIndex }) {
  if (oldIndex !== newIndex)
    emit(
      'reorder',
      props.rows.map((row) => row.name),
    )
}

function getBadges(row) {
  const badges = []
  const error = props.loadErrors[row.name]
  if (error)
    badges.push({
      label: __('Failed to load'),
      theme: 'red',
      tooltip: __('{0}. The page skips this script.', [error]),
    })
  if (row.is_standard) badges.push({ label: __('Standard'), theme: 'gray' })
  if (row.format === 'old')
    badges.push({ label: __('Old format'), theme: 'amber' })
  if (!row.enabled) badges.push({ label: __('Off'), theme: 'gray' })
  return badges
}

function getMenu(row) {
  const last = props.rows.length - 1
  const index = props.rows.indexOf(row)
  return [
    {
      label: row.is_standard ? __('View') : __('Edit'),
      icon: row.is_standard ? 'lucide-eye' : 'lucide-pencil',
      onClick: () => emit('open', row),
    },
    // a new row must be a page script, so an old-format one has no copy
    row.format !== 'old' && {
      label: __('Duplicate'),
      icon: 'lucide-copy-plus',
      onClick: () => emit('duplicate', row),
    },
    index > 0 && {
      label: __('Move to top'),
      icon: 'lucide-arrow-up-to-line',
      onClick: () => emit('move', row, 'top'),
    },
    index < last && {
      label: __('Move to bottom'),
      icon: 'lucide-arrow-down-to-line',
      onClick: () => emit('move', row, 'bottom'),
    },
    !row.is_standard && {
      label: __('Delete'),
      icon: 'lucide-trash-2',
      theme: 'red',
      onClick: () => emit('delete', row),
    },
  ].filter(Boolean)
}

function reloadPage() {
  window.location.reload()
}
</script>
