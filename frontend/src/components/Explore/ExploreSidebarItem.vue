<template>
  <SidebarItem :label="__('Explore CRM')" @click="openExplore()">
    <template #prefix>
      <span class="relative grid size-4 place-items-center">
        <span class="lucide-compass size-4 text-ink-gray-7" />
        <span
          v-if="isCollapsed && hasNews"
          class="absolute -right-1 -top-1 size-1.5 rounded-full bg-surface-gray-9 ring-1 ring-[var(--surface-gray-1)]"
        />
      </span>
    </template>
    <span class="flex-1 truncate text-sm leading-tighter">
      {{ __('Explore CRM') }}
    </span>
    <Badge v-if="hasNews" class="mr-2" :label="__('New')" variant="subtle" />
  </SidebarItem>
</template>

<script setup>
import { computed } from 'vue'
import { Badge, SidebarItem } from 'frappe-ui'
import {
  loadExploreCatalog,
  openExplore,
  unreadExploreReleases,
} from '@/data/explore'

defineProps({
  isCollapsed: { type: Boolean, default: false },
})

const hasNews = computed(() => unreadExploreReleases.value.length > 0)

loadExploreCatalog({ releasesOnly: true }).catch((error) =>
  console.error('Could not check for CRM releases', error),
)
</script>
