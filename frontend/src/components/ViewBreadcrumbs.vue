<!-- Each crumb has the view menu button's 4px padding, so every slash has the
     same 6px gap on both sides; the first is pulled back onto the page's edge. -->
<template>
  <div class="flex min-w-0 items-center">
    <router-link
      :to="route || { name: routeName }"
      class="-ms-0.5 shrink-0 rounded px-1 py-1 text-lg-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
      :class="[
        hasMenu || view || $slots.default
          ? 'text-ink-gray-5 hover:text-ink-gray-7'
          : 'text-ink-gray-7',
      ]"
    >
      {{ label || __(routeName) }}
    </router-link>
    <span
      v-if="hasMenu || view"
      class="mx-0.5 text-base text-ink-gray-4"
      aria-hidden="true"
    >
      /
    </span>
    <!-- a record page's crumb of the list view it came from, drawn as the
         list's view menu so it keeps its place going back -->
    <Button
      v-if="view && !hasMenu"
      variant="ghost"
      class="shrink-0 !px-1 text-lg-medium text-nowrap"
      :label="view.label"
      :route="view.route"
    >
      <template #prefix>
        <Icon :icon="view.icon" class="h-4" />
      </template>
    </Button>
    <template v-if="$slots.default">
      <span class="mx-0.5 text-base text-ink-gray-4" aria-hidden="true">
        /
      </span>
      <slot />
    </template>
    <!-- a right-click opens the open view's ⋯ items -->
    <ActionContextMenu v-if="hasMenu" :groups="openViewGroups">
      <Dropdown
        v-model:open="menuOpen"
        :options="viewControls.viewsDropdownOptions"
      >
        <template #default="{ open }">
          <ShortcutTooltip
            :label="__('Switch view')"
            :combo="shortcut ? getShortcutCombo(shortcut) : ''"
            :disabled="!shortcut"
          >
            <Button
              variant="ghost"
              class="!px-1 text-lg-medium text-nowrap"
              :label="__(viewControls.currentView?.label)"
              :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
            >
              <template v-if="viewControls.currentView?.icon" #prefix>
                <Icon :icon="viewControls.currentView.icon" class="h-4" />
              </template>
              <!-- a saved view with unsaved changes -->
              <template v-if="viewControls.modified" #suffix>
                <span
                  class="size-1.5 rounded-full bg-surface-gray-7"
                  :aria-label="__('Unsaved changes')"
                />
                <span
                  :class="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
                  class="size-4"
                  aria-hidden="true"
                />
              </template>
            </Button>
          </ShortcutTooltip>
        </template>
        <template #item-suffix="{ item, close, selected }">
          <div
            v-if="item.name"
            class="flex flex-row-reverse gap-2 items-center"
          >
            <Dropdown
              side="right"
              :offset="15"
              :options="viewControls.viewActions(item, close)"
            >
              <template #default>
                <Button
                  variant="ghost"
                  class="view-action-btn !size-5 opacity-0"
                  icon="lucide-more-horizontal"
                  @click.stop
                />
              </template>
            </Dropdown>
            <span
              v-if="selected"
              class="lucide-check size-4 text-ink-gray-7"
              aria-hidden="true"
            />
            <span v-if="item.isDefault" class="text-sm text-ink-gray-5">
              {{ __('Default') }}
            </span>
          </div>
          <!-- an item that is not a view (an Inbox scope) has no actions -->
          <span
            v-else-if="selected"
            class="lucide-check size-4 text-ink-gray-7"
            aria-hidden="true"
          />
        </template>
      </Dropdown>
    </ActionContextMenu>
  </div>
</template>
<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { getViewCrumbGroups } from '@/components/ContextMenu/listMenu'
import Icon from '@/components/Icon.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { getShortcutCombo } from '@/utils/shortcuts'
import { Button, Dropdown } from 'frappe-ui'
import { computed } from 'vue'

defineProps({
  // the key that opens the view menu on this page, shown in its tooltip
  shortcut: { type: Object, default: null },
  routeName: { type: String, default: '' },
  // a generic page names its doctype and links to its list instead
  label: { type: String, default: '' },
  route: { type: Object, default: null },
  // a record page's list view, as { label, icon, route } (getViewCrumb)
  view: { type: Object, default: null },
})

const viewControls = defineModel({ type: Object, default: () => ({}) })
const menuOpen = defineModel('menuOpen', { type: Boolean, default: false })
const hasMenu = computed(() =>
  Boolean(viewControls.value?.viewsDropdownOptions),
)
const openViewGroups = computed(() => getViewCrumbGroups(viewControls.value))
</script>

<style scoped>
/* frappe-ui's Menu rewrite dropped the `group` class from item rows, so
   reveal the view actions on row hover/highlight instead of `group-hover`. */
[data-slot='item']:hover .view-action-btn,
[data-slot='item'][data-highlighted] .view-action-btn {
  opacity: 1;
}
</style>
