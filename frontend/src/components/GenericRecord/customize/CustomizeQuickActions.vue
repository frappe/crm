<!-- The quick actions in Arrange page mode: one card around the row the page shows, as it shows it (the row is inert, so its buttons do nothing), drawn with a small bleed so the buttons stay where the page has them. "Edit" at its end opens the "Quick actions" list, and its click area covers the card, so a click anywhere on it opens the list too. The list takes focus as it opens, with no tooltip, so one Esc closes it and focus goes back to Edit. Each row there is the grip (drag it to set the order), the action's icon and label, and an eye that hides or shows it. A hidden action keeps its place, muted; one this record does not show says when it shows in a tooltip. The row behind follows each change. -->
<template>
  <div
    data-quick-actions-card
    class="relative -mb-1 -ml-1 -mr-2 -mt-1 flex min-w-0 cursor-pointer items-center gap-1 rounded-5 border border-outline-gray-2 bg-surface-base p-[3px] transition-colors duration-500 hover:border-outline-gray-3"
    :class="[
      list.isLocked && 'opacity-60',
      // an action Flow just changed lights the card
      hasLit && '!bg-surface-blue-2',
    ]"
    :inert="list.isLocked || undefined"
  >
    <!-- fitted again on each change: the row measures only when it resizes -->
    <div class="min-w-0 flex-1 overflow-hidden" inert>
      <RecordQuickActions
        :key="shownActions.map((action) => action.key).join()"
        :actions="shownActions"
      />
    </div>
    <!-- the list's own focus goes to its container: Popover's would land on a row's grip -->
    <Popover align="end" :autoFocus="false">
      <template #trigger>
        <!-- Edit is the trigger, so focus comes back to it; its ::after spans the card -->
        <Button
          variant="ghost"
          size="sm"
          :label="__('Edit')"
          class="after:absolute after:inset-0 after:rounded-5 after:content-['']"
        />
      </template>
      <template #default>
        <div
          v-focus-on-mount
          tabindex="-1"
          role="group"
          :aria-label="__('Quick actions')"
          class="w-64 p-1.5 outline-none"
        >
          <p
            class="flex h-7 items-center px-2 text-sm font-medium text-ink-gray-4"
          >
            {{ __('Quick actions') }}
          </p>
          <Draggable
            :modelValue="rows"
            itemKey="name"
            :disabled="list.isOrderCode"
            class="flex flex-col gap-px"
            v-bind="drag.options"
            @start="drag.onStart"
            @end="drag.onEnd"
            @update:modelValue="drag.onUpdate"
          >
            <template #item="{ element: action }">
              <div
                class="flex h-8 items-center gap-1.5 rounded pr-0.5 transition-colors duration-500"
                :class="[
                  isMuted(action) ? 'text-ink-gray-5' : 'text-ink-gray-8',
                  list.lit.includes(action.name) && 'bg-surface-blue-3',
                ]"
                :data-action="action.name"
              >
                <Button
                  data-drag-handle
                  variant="ghost"
                  size="xs"
                  icon="lucide-grip-vertical"
                  class="cursor-grab"
                  :label="__('{0}: drag to move', [action.label])"
                  :disabled="list.isOrderCode"
                />
                <component
                  :is="action.icon"
                  v-if="action.icon && typeof action.icon !== 'string'"
                  class="size-4 shrink-0"
                />
                <span
                  v-else
                  class="size-4 shrink-0"
                  :class="action.icon || 'lucide-zap'"
                  aria-hidden="true"
                />
                <Tooltip
                  :text="action.reason"
                  :disabled="!list.isConditional(action.name)"
                  placement="left"
                >
                  <span class="min-w-0 flex-1 truncate text-base">
                    {{ action.label }}
                  </span>
                </Tooltip>
                <Button
                  variant="ghost"
                  size="xs"
                  :icon="isHidden(action) ? 'lucide-eye-off' : 'lucide-eye'"
                  :label="
                    isHidden(action)
                      ? __('Show {0}', [action.label])
                      : __('Hide {0}', [action.label])
                  "
                  :tooltip="isHidden(action) ? __('Show') : __('Hide')"
                  :disabled="!list.canChange(action.name)"
                  @click="toggle(action)"
                />
              </div>
            </template>
          </Draggable>
        </div>
      </template>
    </Popover>
  </div>
</template>

<script setup>
import RecordQuickActions from '@/components/GenericRecord/RecordQuickActions.vue'
import { getShownActions } from '@/components/GenericRecord/customize/pageItems'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { Button, Popover, Tooltip } from 'frappe-ui'
import { computed } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The quick actions, a LayoutList. */
  list: { type: Object, required: true },
  /** The page's quick actions, those it does not show too (getPanelQuickActions). */
  actions: { type: Array, required: true },
})

const vFocusOnMount = {
  mounted: (element) => element.focus({ preventScroll: true }),
}

const drag = useSortDrag((names) => props.list.move(names))

const rows = computed(() =>
  props.list.order.map((name) => props.list.items[name]),
)
const shownActions = computed(() => getShownActions(props.actions, props.list))
// a change Flow makes lights Edit too: the list is mostly closed
const hasLit = computed(() =>
  rows.value.some((action) => props.list.lit.includes(action.name)),
)

function isHidden(action) {
  return props.list.hidden.includes(action.name)
}

function isMuted(action) {
  return isHidden(action) || props.list.isConditional(action.name)
}

function toggle(action) {
  if (isHidden(action)) props.list.show(action.name)
  else props.list.hide(action.name)
}
</script>
