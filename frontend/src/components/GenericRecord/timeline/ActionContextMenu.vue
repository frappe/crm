<!-- A copy of @framework/ui's ActionContextMenu until CRM's frappe ships it: right-click inside the default slot opens the groups' items at the cursor, on a computer. A phone, an empty menu, a link, an editable field or text selected before the click keep the browser's own menu. -->
<template>
  <!-- the trigger grows like the row it wraps, so a card keeps the full width -->
  <slot v-if="isPhone" />
  <ContextMenu v-else :options="options">
    <div class="flex min-w-0 grow">
      <!-- stops the right-click before the menu's trigger when the browser's menu fits better -->
      <div
        ref="area"
        class="contents"
        @pointerdown.capture="rememberSelection"
        @contextmenu="keepNativeMenu"
      >
        <slot />
      </div>
    </div>
  </ContextMenu>
</template>

<script setup>
import { isPhone } from '@/composables/phone'
import { ContextMenu } from 'frappe-ui'
import { computed, ref } from 'vue'
import { hasSelectionIn, menuOptions, wantsNativeMenu } from './rowMenu'

const props = defineProps({
  /** [{ label?, items: [{ label, icon?, theme?, onClick }] }] */
  groups: { type: Array, required: true },
})

const options = computed(() => menuOptions(props.groups))
const area = ref()
let hadSelection = false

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
