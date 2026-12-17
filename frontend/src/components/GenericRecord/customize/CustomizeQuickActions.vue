<!-- The quick actions in Arrange page mode: one card around the row the page shows, as it shows it (the row is inert, so its buttons do nothing), drawn with a small bleed so the buttons stay where the page has them. "Edit" at its end opens the "Quick actions" list, and its click area covers the card, so a click anywhere on it opens the list too. A right-click on the card opens a switch per action and "Change order…", which opens the list. The list takes focus as it opens, with no tooltip, so one Esc closes it and focus goes back to Edit; it scrolls when it is long. Each row (QuickActionRow) has the grip, icon, name, ⋯ and eye. The row behind follows each change. -->
<template>
  <ContextMenu :options="cardMenu">
    <div
      data-quick-actions-card
      class="relative -mb-1 -ml-1 -mr-2 -mt-1 flex min-w-0 cursor-pointer items-center gap-1 rounded-5 border border-outline-gray-2 bg-surface-base p-[3px] hover:border-outline-gray-3"
    >
      <!-- fitted again on each change: the row measures only when it resizes -->
      <div class="min-w-0 flex-1 overflow-hidden" inert>
        <RecordQuickActions
          :key="
            shownActions.map((action) => `${action.key}:${action.label}`).join()
          "
          :actions="shownActions"
        />
      </div>
      <!-- the list's own focus goes to its container: Popover's would land on a row's grip -->
      <Popover v-model:open="listOpen" align="end" :autoFocus="false">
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
            class="max-h-[min(30rem,calc(100vh-12rem))] w-80 overflow-y-auto p-1.5 outline-none"
          >
            <p
              class="flex h-7 items-center px-2 text-sm font-medium text-ink-gray-4"
            >
              {{ __('Quick actions') }}
            </p>
            <Draggable
              :modelValue="rows"
              itemKey="name"
              :disabled="list.isOrderCode || Boolean(editing)"
              class="customize-drop-tight flex flex-col gap-px"
              v-bind="drag.options"
              @start="drag.onStart"
              @unchoose="drag.onUnchoose"
              @end="drag.onEnd"
              @update:modelValue="drag.onUpdate"
            >
              <template #item="{ element: action }">
                <QuickActionRow
                  :list="list"
                  :name="action.name"
                  :scope="scope"
                  :editing="editing === action.name"
                  @update:editing="
                    (isEditing) => (editing = isEditing ? action.name : null)
                  "
                />
              </template>
            </Draggable>
          </div>
        </template>
      </Popover>
    </div>
  </ContextMenu>
</template>

<script setup>
import RecordQuickActions from '@/components/GenericRecord/RecordQuickActions.vue'
import QuickActionRow from '@/components/GenericRecord/customize/QuickActionRow.vue'
import { getQuickActionsMenu } from '@/components/GenericRecord/customize/itemMenus'
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { getShownActions } from '@/components/GenericRecord/customize/pageItems'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { Button, ContextMenu, Popover } from 'frappe-ui'
import { computed, ref } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The quick actions, a LayoutList. */
  list: { type: Object, required: true },
  /** The page's quick actions, those it does not show too (getPanelQuickActions). */
  actions: { type: Array, required: true },
  /** 'me' or 'everyone'. */
  scope: { type: String, required: true },
})

const vFocusOnMount = {
  mounted: (element) => element.focus({ preventScroll: true }),
}

const drag = useSortDrag((names) => props.list.move(names))
const listOpen = ref(false)
// the row whose name is edited in place
const editing = ref(null)

const rows = computed(() =>
  props.list.order.map((name) => props.list.items[name]),
)
const shownActions = computed(() => getShownActions(props.actions, props.list))

const cardMenu = computed(() =>
  getQuickActionsMenu(props.list, {
    scope: props.scope,
    onChangeOrder: () => afterMenuCloses(() => (listOpen.value = true)),
  }),
)
</script>
