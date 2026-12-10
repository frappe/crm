<!-- A copy of @framework/ui's ActionContextMenu until CRM's frappe ships it: right-click inside the default slot opens the groups' items at the cursor, on a computer. A phone, an empty menu, a link, an editable field or text selected before the click keep the browser's own menu. The slot gets `close`, for an item that keeps the menu open. On a phone (CRM's own), a long-press on the card's header opens the items in a sheet; the body keeps the phone's text selection. -->
<template>
  <!-- the trigger grows like the row it wraps, so a card keeps the full width -->
  <div v-if="isPhone" ref="item" class="flex min-w-0 grow">
    <slot :close="() => {}" />
    <DropdownSheet v-model:open="sheetOpen" :options="options" :title="title" />
  </div>
  <ContextMenu v-else v-slot="{ close }" v-model:open="open" :options="options">
    <div class="flex min-w-0 grow">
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
import { hasSelectionIn, menuOptions, wantsNativeMenu } from './rowMenu'

const props = defineProps({
  /** [{ label?, items: [{ label, icon?, theme?, checked?, keepOpen?, onClick }] }] */
  groups: { type: Array, required: true },
  /** The phone sheet's title, such as "Email". */
  title: { type: String, default: '' },
})

const open = defineModel('open', { type: Boolean, default: false })

const options = computed(() => menuOptions(props.groups))
const area = ref()
let hadSelection = false

const item = ref(null)
const sheetOpen = ref(false)
// @framework/ui TimelineCard's header slot: the `.timeline-card` root's first child
const header = computed(() =>
  item.value?.querySelector('.timeline-card > :first-child'),
)
useLongPress(header, () => (sheetOpen.value = options.value.length > 0))

// before the right button's own default (a Mac selects the word under it)
function rememberSelection(event) {
  if (event.button === 2)
    hadSelection = !!area.value && hasSelectionIn(area.value)
}

function keepNativeMenu(event) {
  if (!options.value.length || wantsNativeMenu(event, hadSelection))
    event.stopPropagation()
  hadSelection = false
}
</script>
