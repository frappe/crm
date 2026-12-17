<!-- A section as one cell of the collapsed rail. Hover, click or Enter opens its pages in a menu beside it. -->
<template>
  <Popover
    v-model:open="open"
    trigger="manual"
    side="right"
    align="start"
    :offset="12"
    :autoFocus="false"
  >
    <template #trigger>
      <SidebarItem
        ref="cell"
        :label="open ? '' : name"
        :aria-label="name"
        aria-haspopup="true"
        :aria-expanded="open"
        :active="isActive"
        @click="onClick"
        @pointerenter="hover(true)"
        @pointerleave="hover(false)"
      >
        <template #prefix>
          <Icon :icon="section.icon" class="size-4 text-ink-gray-7" />
        </template>
        <!-- Empty, so the tooltip reads only `label` and hides while the menu is open. -->
        <span />
      </SidebarItem>
    </template>
    <div
      ref="menu"
      @pointerenter="hover(true)"
      @pointerleave="hover(false)"
      @keydown.esc="focusCell"
    >
      <AppSidebarSectionMenu
        :name="name"
        :links="section.views"
        :activeItem="activeItem"
        @select="onSelect"
      />
    </div>
  </Popover>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import AppSidebarSectionMenu from '@/components/Layouts/AppSidebarSectionMenu.vue'
import { ROW_MENU_OPEN } from '@/components/Layouts/sidebarMenu'
import { isNewTabClick } from '@/utils/navigation'
import { Popover, SidebarItem } from 'frappe-ui'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  provide,
  ref,
  useTemplateRef,
} from 'vue'

const HOVER_DELAY = 150

const props = defineProps({
  section: { type: Object, required: true },
  activeItem: { type: [String, Number], default: null },
})

const emit = defineEmits(['select'])

const open = ref(false)
const cell = useTemplateRef('cell')
const menu = useTemplateRef('menu')
const name = computed(() => __(props.section.name))
const isActive = computed(() =>
  props.section.views.some((link) => link.key === props.activeItem),
)

let hoverTimer = null
onBeforeUnmount(() => clearTimeout(hoverTimer))

// Leaving the cell for the menu (or back) cancels the close, so the pointer can cross the gap.
// A row's right-click menu keeps the pages open; as it closes they close, unless the pointer is on them.
let isRowMenuOpen = false
function hover(inside) {
  clearTimeout(hoverTimer)
  hoverTimer = setTimeout(
    () => (open.value = inside || isRowMenuOpen || isHovered()),
    HOVER_DELAY,
  )
}

const isHovered = () => Boolean(menu.value?.matches(':hover'))

provide(ROW_MENU_OPEN, (isOpen) => {
  isRowMenuOpen = isOpen
  if (!isOpen) hover(false)
})

// A keyboard press (Enter or Space) clicks with `detail` 0; it moves focus to the first page.
async function onClick(event) {
  clearTimeout(hoverTimer)
  open.value = true
  if (event.detail !== 0) return
  await nextTick()
  menu.value?.querySelector('a')?.focus()
}

function onSelect(event, key) {
  emit('select', event, key)
  if (!isNewTabClick(event)) open.value = false
}

// The manual trigger gets no focus back from the popover on Escape.
function focusCell() {
  cell.value?.$el.querySelector('button')?.focus()
}
</script>
