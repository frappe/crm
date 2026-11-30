<template>
  <div class="flex items-center">
    <router-link
      :to="route || { name: routeName }"
      class="px-0.5 py-1 text-lg-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
      :class="[
        viewControls && viewControls.viewsDropdownOptions
          ? 'text-ink-gray-5 hover:text-ink-gray-7'
          : 'text-ink-gray-7',
      ]"
    >
      {{ label || __(routeName) }}
    </router-link>
    <span
      v-if="viewControls && viewControls.viewsDropdownOptions"
      class="mx-0.5 text-base text-ink-gray-4"
      aria-hidden="true"
    >
      /
    </span>
    <Dropdown
      v-if="viewControls && viewControls.viewsDropdownOptions"
      :options="viewControls.viewsDropdownOptions"
    >
      <template #default="{ open }">
        <Button
          variant="ghost"
          class="text-lg-medium text-nowrap"
          :label="__(viewControls.currentView?.label)"
          :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
        >
          <template #prefix>
            <Icon :icon="viewControls.currentView?.icon" class="h-4" />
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
      </template>
      <template #item-suffix="{ item, close, selected }">
        <div v-if="item.name" class="flex flex-row-reverse gap-2 items-center">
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
      </template>
    </Dropdown>
  </div>
</template>
<script setup>
import Icon from '@/components/Icon.vue'
import { Dropdown } from 'frappe-ui'

defineProps({
  routeName: { type: String, default: '' },
  // a generic page names its doctype and links to its list instead
  label: { type: String, default: '' },
  route: { type: Object, default: null },
})

const viewControls = defineModel({ type: Object, default: () => ({}) })
</script>

<style scoped>
/* frappe-ui's Menu rewrite dropped the `group` class from item rows, so
   reveal the view actions on row hover/highlight instead of `group-hover`. */
[data-slot='item']:hover .view-action-btn,
[data-slot='item'][data-highlighted] .view-action-btn {
  opacity: 1;
}
</style>
