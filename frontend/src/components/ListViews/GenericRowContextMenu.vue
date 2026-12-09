<!-- The menu at a generic list row's right-click; getRowContextMenu builds its options. -->
<template>
  <ContextMenu
    :options="menuOptions"
    @update:open="(open) => open || emit('close')"
  >
    <div
      ref="anchor"
      class="fixed size-0"
      :style="{ left: `${at.x}px`, top: `${at.y}px` }"
    />
  </ContextMenu>
</template>

<script setup>
import { ContextMenu, KeyboardShortcut } from 'frappe-ui'
import { computed, h, nextTick, ref, watch } from 'vue'

const props = defineProps({
  // where it opens: {x, y} in the viewport
  at: { type: Object, required: true },
  options: { type: Array, required: true },
})

const emit = defineEmits(['close'])

// an option's `shortcut` ('Mod+C') shows at the end of its row
const menuOptions = computed(() =>
  props.options.map((group) => ({
    ...group,
    options: group.options.map(withShortcut),
  })),
)

function withShortcut({ shortcut, ...option }) {
  if (!shortcut) return option
  const suffix = () =>
    h(KeyboardShortcut, { combo: shortcut, class: 'text-ink-gray-5' })
  return { ...option, slots: { suffix } }
}

const anchor = ref(null)

// the menu opens where a contextmenu event lands, so the anchor replays one at the point
watch(
  () => props.at,
  async ({ x, y }) => {
    await nextTick()
    anchor.value?.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
      }),
    )
  },
  { immediate: true },
)
</script>
