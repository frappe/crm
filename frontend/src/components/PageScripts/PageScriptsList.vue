<template>
  <div class="flex flex-col">
    <p class="text-p-base text-ink-gray-6">
      {{
        __(
          'Scripts change the {0} page for everyone. When two scripts set the same thing, the higher one in this list wins.',
          [noun],
        )
      }}
    </p>
    <div class="mt-5 mb-1 text-p-base-medium text-ink-gray-5">
      {{ __('Site scripts') }}
    </div>
    <div v-if="loading" class="-mx-3 flex flex-col">
      <div v-for="i in 3" :key="i" class="flex h-15 items-center gap-3 px-3">
        <Skeleton class="size-4 rounded" />
        <div class="flex flex-1 flex-col gap-2">
          <Skeleton class="h-3.5 w-40 rounded" />
          <Skeleton class="h-3.5 w-64 rounded" />
        </div>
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
    <Draggable
      v-else
      :list="rows"
      item-key="name"
      handle=".drag-handle"
      class="-mx-3 flex flex-col"
      ghost-class="opacity-50"
      @end="onDragEnd"
    >
      <template #item="{ element: row }">
        <div
          class="group flex h-15 cursor-pointer items-center gap-3 rounded-lg px-3 hover:bg-surface-gray-1"
          @click="emit('open', row)"
        >
          <span
            class="drag-handle lucide-grip-vertical size-4 shrink-0 cursor-grab text-ink-gray-4"
            :aria-label="__('Drag to reorder')"
            @click.stop
          />
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <div class="flex min-w-0 items-center gap-2">
              <span
                class="truncate text-p-base-medium"
                :class="row.enabled ? 'text-ink-gray-9' : 'text-ink-gray-5'"
              >
                {{ row.name }}
              </span>
              <Badge
                v-for="badge in getBadges(row)"
                :key="badge.label"
                :label="badge.label"
                :theme="badge.theme"
                variant="subtle"
              />
            </div>
            <span
              class="truncate text-p-base"
              :class="
                loadErrors[row.name] ? 'text-ink-red-6' : 'text-ink-gray-5'
              "
            >
              {{ getSubtitle(row) }}
            </span>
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
    <template v-if="hasRecordFile">
      <div class="mt-3 mb-1 text-p-base-medium text-ink-gray-5">
        {{ __('Built into CRM') }}
      </div>
      <div class="-mx-3 flex h-15 items-center gap-3 px-3">
        <span class="lucide-lock size-4 shrink-0 text-ink-gray-4" />
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="truncate text-p-base-medium text-ink-gray-7">
            {{ __("CRM's own {0} page", [noun]) }}
          </span>
          <span class="truncate text-p-base text-ink-gray-5">
            {{ __('Runs first, so every site script wins over it.') }}
          </span>
        </div>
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
      <Button
        variant="solid"
        iconLeft="lucide-plus"
        :label="__('New script')"
        @click="emit('new')"
      />
    </div>
  </div>
</template>

<script setup>
import EmptyState from '@/components/ListViews/EmptyState.vue'
import { Badge, Button, Dropdown, Skeleton, Switch } from 'frappe-ui'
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
  'toggle',
  'reorder',
  'move',
  'duplicate',
  'delete',
  'view-file',
  'undo',
])

function onDragEnd({ oldIndex, newIndex }) {
  if (oldIndex !== newIndex)
    emit(
      'reorder',
      props.rows.map((row) => row.name),
    )
}

function getBadges(row) {
  const badges = []
  if (props.loadErrors[row.name])
    badges.push({ label: __('Failed to load'), theme: 'red' })
  if (row.is_standard) badges.push({ label: __('Standard'), theme: 'gray' })
  if (row.format === 'old')
    badges.push({ label: __('Old format'), theme: 'amber' })
  if (!row.enabled) badges.push({ label: __('Off'), theme: 'gray' })
  return badges
}

function getSubtitle(row) {
  const error = props.loadErrors[row.name]
  if (error) return __('{0}. The page skips this script.', [error])
  return row.summary || __('Does nothing yet.')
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
