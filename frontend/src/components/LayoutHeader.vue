<template>
  <Teleport v-if="showHeader" to="#app-header">
    <slot>
      <!-- a right-click on the header opens `menuGroups`, the page's ⋯ items -->
      <component
        :is="menuGroups ? ActionContextMenu : Bare"
        :groups="menuGroups"
      >
        <header
          class="flex h-10.5 min-w-0 grow items-center justify-between gap-2 py-[7px] sm:pl-5 pl-2"
        >
          <!-- shrinks only once the right side is down to its own controls, so
               script buttons move into ⋯ before the title is shortened -->
          <div class="flex min-w-0 items-center gap-2">
            <slot name="left-header" />
          </div>
          <!-- takes the free space, so CustomActions can fit its buttons in it -->
          <div class="flex min-w-0 flex-1 items-center justify-end gap-2">
            <slot name="right-header" class="flex items-center gap-2" />
          </div>
        </header>
      </component>
    </slot>
  </Teleport>
</template>
<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { ref, nextTick } from 'vue'

defineProps({
  /** The header's right-click menu (ActionContextMenu's groups) on a page that has one. */
  menuGroups: { type: Array, default: null },
})

// a page with no header menu draws the header as it is
const Bare = (_, { slots }) => slots.default?.()

const showHeader = ref(false)

nextTick(() => {
  showHeader.value = true
})
</script>
