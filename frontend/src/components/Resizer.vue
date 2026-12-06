<template>
  <div
    class="relative"
    :class="{
      'transition-[width] duration-200': collapsible && !sidebarResizing,
    }"
    :style="{ width: `${collapsed ? collapsedWidth : sidebarWidth}px` }"
  >
    <slot v-bind="{ sidebarResizing, sidebarWidth, collapsed, toggle }" />
    <!-- the grab area reaches 2px past the edge; the 4px bar stays inside -->
    <div
      class="peer absolute z-10 h-full w-1.5 cursor-col-resize before:absolute before:inset-y-0 before:w-1 before:bg-surface-gray-4 before:opacity-0 before:transition-opacity hover:before:opacity-100"
      :class="{
        'before:opacity-100': sidebarResizing,
        '-left-0.5 before:right-0': side == 'right',
        '-right-0.5 before:left-0': side == 'left',
      }"
      @mousedown="startResize"
      @click="onEdgeClick"
    />
    <!-- the round chevron shows on hover over the panel's edge, and always on the strip -->
    <button
      v-if="collapsible"
      type="button"
      class="absolute bottom-1/3 z-20 grid size-6 translate-y-1/2 place-content-center rounded-full border border-outline-gray-2 bg-surface-base text-ink-gray-5 shadow-sm transition hover:bg-surface-gray-2 focus-visible:opacity-100 focus-visible:focus-ring"
      :class="[
        side == 'right' ? '-left-3' : '-right-3',
        collapsed
          ? 'opacity-100'
          : 'opacity-0 hover:opacity-100 peer-hover:opacity-100',
      ]"
      :aria-label="collapsed ? __('Expand panel') : __('Collapse panel')"
      :aria-expanded="!collapsed"
      @click="toggle"
    >
      <!-- the sidebar's chevron (SidebarEdge), mirrored for a right-hand panel -->
      <span
        class="size-4 transition-transform"
        :class="[
          side == 'right' ? 'lucide-chevron-right' : 'lucide-chevron-left',
          { 'rotate-180': collapsed },
        ]"
        aria-hidden="true"
      />
    </button>
  </div>
</template>
<script setup>
import { ref } from 'vue'

// a collapsible panel collapses once dragged this far under its minimum, and
// its strip reopens once dragged this far out
const COLLAPSE_SLACK = 60
const REOPEN_DISTANCE = 40

const props = defineProps({
  defaultWidth: { type: Number, default: 352 },
  minWidth: { type: Number, default: 16 * 16 },
  maxWidth: { type: Number, default: 30 * 16 },
  side: { type: String, default: 'left' },
  parent: { type: Object, default: null },
  /** Where the width is kept; `<storageKey>Collapsed` keeps the collapsed state. */
  storageKey: { type: String, default: 'sidebarWidth' },
  /** A click on the edge, or a drag far under minWidth, collapses it to a strip. */
  collapsible: { type: Boolean, default: false },
  collapsedWidth: { type: Number, default: 48 },
})

const sidebarResizing = ref(false)
const sidebarWidth = ref(getInitialWidth())
const collapsed = ref(
  props.collapsible &&
    localStorage.getItem(`${props.storageKey}Collapsed`) === '1',
)
// a drag that resized or toggled must not toggle again on its closing click
let dragged = false
let startX = 0

function getInitialWidth() {
  let storedWidth = Number(localStorage.getItem(props.storageKey))
  if (
    storedWidth &&
    storedWidth >= props.minWidth &&
    storedWidth <= props.maxWidth
  ) {
    return storedWidth
  }
  return props.defaultWidth
}

function toggle() {
  collapsed.value = !collapsed.value
  localStorage.setItem(
    `${props.storageKey}Collapsed`,
    collapsed.value ? '1' : '0',
  )
}

function onEdgeClick() {
  if (props.collapsible && !dragged) toggle()
}

function startResize(e) {
  dragged = false
  startX = e.clientX
  document.addEventListener('mousemove', resize)
  document.addEventListener('mouseup', stopResize)
}

function stopResize() {
  document.body.classList.remove('select-none')
  document.body.classList.remove('cursor-col-resize')
  document.querySelectorAll('.select-text1').forEach((el) => {
    el.classList.remove('select-text1')
    el.classList.add('select-text')
  })
  if (sidebarResizing.value) {
    localStorage.setItem(props.storageKey, sidebarWidth.value)
  }
  sidebarResizing.value = false
  document.removeEventListener('mousemove', resize)
  document.removeEventListener('mouseup', stopResize)
}

function resize(e) {
  if (Math.abs(e.clientX - startX) > 2) dragged = true
  let width = props.side == 'left' ? e.clientX : window.innerWidth - e.clientX
  width = width - (props.parent ? distance() : 0)
  if (props.collapsible && shouldToggle(width)) {
    toggle()
    stopResize()
    return
  }
  if (collapsed.value) return

  sidebarResizing.value = true
  document.body.classList.add('select-none')
  document.body.classList.add('cursor-col-resize')
  document.querySelectorAll('.select-text').forEach((el) => {
    el.classList.remove('select-text')
    el.classList.add('select-text1')
  })
  sidebarWidth.value = width

  // snap to props.defaultWidth
  let range = [props.defaultWidth - 10, props.defaultWidth + 10]
  if (sidebarWidth.value > range[0] && sidebarWidth.value < range[1]) {
    sidebarWidth.value = props.defaultWidth
  }

  if (sidebarWidth.value < props.minWidth) {
    sidebarWidth.value = props.minWidth
  }
  if (sidebarWidth.value > props.maxWidth) {
    sidebarWidth.value = props.maxWidth
  }
}

// a strip reopens when dragged out; an open panel collapses far under its minimum
function shouldToggle(width) {
  if (collapsed.value) return width >= props.collapsedWidth + REOPEN_DISTANCE
  return width < props.minWidth - COLLAPSE_SLACK
}

function distance() {
  if (!props.parent) return 0
  const rect = props.parent.getBoundingClientRect()
  return rect[props.side]
}
</script>
