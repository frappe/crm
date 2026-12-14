<!-- A copy of @framework/ui's ActionContextMenu until CRM's frappe ships it: right-click inside the default slot opens the groups' items at the cursor, on a computer. Shift, an empty menu, an editable field, text selected before the click or a link (unless `ownsLinks`) keep the browser's own menu. Menus nest: the innermost one under the pointer takes the right-click, and no menu around it opens. The slot gets `close`, for an item that keeps the menu open. On a phone (CRM's own), a long-press on a timeline card's header opens the items in a sheet; the body keeps the phone's text selection. -->
<template>
  <!-- the trigger grows like the row it wraps, so a card keeps the full width;
       min-h-0 keeps a tab body's own scroller in a column -->
  <div v-if="isPhone" ref="item" class="flex min-h-0 min-w-0 grow">
    <slot :close="() => {}" />
    <DropdownSheet v-model:open="sheetOpen" :options="options" :title="title" />
  </div>
  <ContextMenu v-else v-slot="{ close }" v-model:open="open" :options="options">
    <!-- the trigger keeps a right-click from the menus around it -->
    <div class="flex min-h-0 min-w-0 grow" @contextmenu="stopAtTrigger">
      <!-- stops the right-click before the menu's trigger when the browser's menu fits better -->
      <div
        ref="area"
        class="contents"
        @pointerdown.capture="rememberSelection"
        @contextmenu="keepNativeMenu"
      >
        <slot :close="close" />
      </div>
    </div>
  </ContextMenu>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import { isPhone } from '@/composables/phone'
import { useLongPress } from '@/composables/useLongPress'
import { ContextMenu } from 'frappe-ui'
import { computed, ref } from 'vue'
import { hasSelectionIn, menuOptions, wantsNativeMenu } from './actionMenu'

const props = defineProps({
  /** [{ label?, items: [{ label, icon?, theme?, shortcut?, checked?, keepOpen?, items?, onClick }] }] */
  groups: { type: Array, required: true },
  /** The phone sheet's title, such as "Email". */
  title: { type: String, default: '' },
  /** A link inside the slot gets this menu, not the browser's: a row or card that is a link. */
  ownsLinks: { type: Boolean, default: false },
})

const open = defineModel('open', { type: Boolean, default: false })

const options = computed(() => menuOptions(props.groups))
const area = ref()
let hadSelection = false

const item = ref(null)
const sheetOpen = ref(false)
// @framework/ui TimelineCard's header slot, on the card this menu wraps: a
// menu around a whole timeline leaves its cards' long-press to their own
const header = computed(() =>
  item.value?.querySelector(':scope > .timeline-card > :first-child'),
)
useLongPress(header, () => (sheetOpen.value = options.value.length > 0))

// before the right button's own default (a Mac selects the word under it)
function rememberSelection(event) {
  if (event.button === 2)
    hadSelection = !!area.value && hasSelectionIn(area.value)
}

function keepNativeMenu(event) {
  if (
    !options.value.length ||
    wantsNativeMenu(event, hadSelection, props.ownsLinks)
  )
    event.stopPropagation()
  hadSelection = false
}

function stopAtTrigger(event) {
  event.stopPropagation()
}
</script>
