<!-- Around an app's page in place of a standard one: a right-click where the page has no menu of its own offers Open standard page, which runs `open`. Without `open`, the page alone. -->
<template>
  <ActionContextMenu v-if="open" :groups="groups">
    <!-- a column, so the page fills the width as it does without the menu -->
    <div class="flex min-h-0 min-w-0 grow flex-col">
      <slot />
    </div>
  </ActionContextMenu>
  <slot v-else />
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { standardPageItem } from '@/pageFiles/standardPage'
import { computed } from 'vue'

const props = defineProps({
  /** Opens the standard page; null for no menu. */
  open: { type: Function, default: null },
})

const groups = computed(() => [{ items: [standardPageItem(props.open)] }])
</script>
