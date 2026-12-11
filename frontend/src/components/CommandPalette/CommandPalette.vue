<!-- Search: open while the URL hash is "#search". A dialog on a computer, a full-screen layer on a phone. -->
<template>
  <Teleport v-if="isPhone" to="body">
    <!-- as tall as the visible screen: the keyboard never covers the last rows -->
    <div
      v-if="commandPaletteOpen"
      class="fixed inset-x-0 top-0 z-40 flex h-dvh flex-col bg-surface-base pb-[env(safe-area-inset-bottom,0px)]"
      :style="visibleBox"
      role="dialog"
      aria-modal="true"
      :aria-label="__('Search')"
    >
      <CommandPalettePhone />
    </div>
  </Teleport>
  <Dialog
    v-else
    v-model:open="commandPaletteOpen"
    bare
    size="2xl"
    position="top"
    padding-top="10vh"
  >
    <CommandPaletteBody />
  </Dialog>
</template>

<script setup>
import { Dialog, toast } from 'frappe-ui'
import { watch } from 'vue'
import CommandPaletteBody from './CommandPaletteBody.vue'
import CommandPalettePhone from './CommandPalettePhone.vue'
import { useVisibleBox } from './useVisibleBox'
import {
  askFlow,
  hideAskFlow,
  loadAskFlowAvailability,
  setAskFlowSocket,
  showAskFlow,
} from '@/components/FlowChat/askFlow'
import { globalStore } from '@/stores/global'
import { isPhone } from '@/composables/phone'
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts'
import { SHORTCUTS, matchesShortcut } from '@/utils/shortcuts'
import {
  closeCommandPalette,
  commandPaletteOpen,
  openCommandPalette,
  restoreCommandPaletteFocus,
} from '@/composables/useCommandPalette'
import { useCRMCommands } from './useCRMCommands'

useCRMCommands()
const visibleBox = useVisibleBox(
  () => isPhone.value && commandPaletteOpen.value,
)
setAskFlowSocket(globalStore().$socket)

function togglePalette() {
  if (commandPaletteOpen.value) closeCommandPalette()
  else openCommandPalette()
}

useKeyboardShortcuts({
  ignoreTyping: false,
  skipWhenDialogOpen: false,
  shortcuts: [
    {
      match: (event) => matchesShortcut(event, SHORTCUTS.openSearch),
      guard: (event) => !event.target?.closest?.('.ProseMirror'),
      action: togglePalette,
    },
  ],
})

watch(
  commandPaletteOpen,
  (open, wasOpen) => {
    if (open) return loadAskFlowAvailability()
    if (!wasOpen) return
    restoreCommandPaletteFocus()
    if (askFlow.open && askFlow.status === 'working') notifyStillAnswering()
    hideAskFlow()
  },
  { immediate: true },
)

function notifyStillAnswering() {
  toast.info(__('Flow is still answering'), {
    action: {
      label: __('Show'),
      onClick: () => openCommandPalette().then(showAskFlow),
    },
  })
}
</script>

<style>
.dialog-content:has(.crm-command-palette) {
  border-radius: 0.55rem;
  transform-origin: center;
}

.dialog-content[data-state='open']:has(.crm-command-palette) {
  animation: palette-open 180ms cubic-bezier(0.2, 1, 0.4, 1);
}

@keyframes palette-open {
  from {
    opacity: 0;
    transform: scale(0.94);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .dialog-content[data-state='open']:has(.crm-command-palette) {
    animation: none;
  }
}

@property --palette-fade-top {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}

@property --palette-fade-bottom {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}

/* Scroll-driven edge fade; no fade at either end or when nothing scrolls. */
.crm-command-palette-list {
  mask-image: linear-gradient(
    to bottom,
    transparent,
    #000 var(--palette-fade-top),
    #000 calc(100% - var(--palette-fade-bottom)),
    transparent
  );
  animation:
    palette-fade-top linear both,
    palette-fade-bottom linear both;
  animation-timeline: scroll(self), scroll(self);
  animation-range:
    0 2rem,
    calc(100% - 2rem) 100%;
}

@keyframes palette-fade-top {
  to {
    --palette-fade-top: 2.5rem;
  }
}

@keyframes palette-fade-bottom {
  from {
    --palette-fade-bottom: 2.5rem;
  }
  to {
    --palette-fade-bottom: 0px;
  }
}
</style>
