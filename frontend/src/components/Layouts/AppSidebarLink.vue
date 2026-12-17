<template>
  <ActionContextMenu :groups="groups" ownsLinks @update:open="onMenuOpen">
    <SidebarItem
      class="w-full"
      :route="link.to"
      :label="label"
      :active="active"
      @click="emit('select', $event, link.key)"
      @pointerenter="link.warm?.()"
      @focus="link.warm?.()"
    >
      <template #prefix>
        <Icon :icon="link.icon" class="size-4 text-ink-gray-7" />
      </template>
      <Tooltip
        :text="label"
        side="right"
        :hoverDelay="1500"
        :disabled="isCollapsed"
      >
        <span class="truncate text-sm">{{ label }}</span>
      </Tooltip>
      <!-- a number, no dot; the rail shows none -->
      <Badge
        v-if="count && !isCollapsed"
        class="ml-auto mr-2"
        :label="count"
        variant="subtle"
      />
    </SidebarItem>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import Icon from '@/components/Icon.vue'
import {
  ROW_MENU_OPEN,
  getLinkGroups,
  useSavedViewMenu,
  useSidebarMenu,
} from '@/components/Layouts/sidebarMenu'
import { getStandardPageOpener } from '@/pageFiles/standardPage'
import { copyToClipboard } from '@/utils'
import { Badge, SidebarItem, Tooltip, sidebarCollapsedKey } from 'frappe-ui'
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  link: { type: Object, required: true },
  active: { type: Boolean, default: false },
  count: { type: [Number, String], default: '' },
})

const emit = defineEmits(['select'])

const router = useRouter()

// `verbatim` is for text a user wrote, such as a chat's title: it is not a string of the app.
const label = computed(() =>
  props.link.verbatim ? props.link.label : __(props.link.label),
)

// Outside a Sidebar (the rail's section menu) a row is never collapsed.
const isCollapsed = inject(
  sidebarCollapsedKey,
  computed(() => false),
)

const sidebarMenu = useSidebarMenu()
const onRowMenuOpen = inject(ROW_MENU_OPEN, () => {})
// a pinned or public view's row also has the view's own actions
const viewMenu = props.link.isSavedView
  ? useSavedViewMenu(props.link.key)
  : null

const href = () =>
  new URL(router.resolve(props.link.to).href, window.location.origin).href

const groups = computed(() =>
  getLinkGroups({
    openInNewTab: () => window.open(href(), '_blank', 'noopener'),
    openStandard: getStandardPageOpener(router, props.link.to),
    copyLink: () => copyToClipboard(href()),
    viewOptions: viewMenu?.menu.savedViewActions(props.link.key, () => {}),
    customizeItem: sidebarMenu.customizeItem(),
  }),
)

function onMenuOpen(open) {
  onRowMenuOpen(open)
  // the view's Edit and Duplicate dialogs draw from the sidebar, which outlives this row
  if (open && viewMenu) sidebarMenu.hostViewMenu(viewMenu)
}
</script>
