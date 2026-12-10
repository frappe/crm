<template>
  <SidebarItem
    :route="link.to"
    :label="__(link.label)"
    :active="active"
    @click="emit('select', $event, link.key)"
    @pointerenter="link.warm?.()"
    @focus="link.warm?.()"
  >
    <template #prefix>
      <Icon :icon="link.icon" class="size-4 text-ink-gray-7" />
    </template>
    <Tooltip
      :text="__(link.label)"
      side="right"
      :hoverDelay="1500"
      :disabled="isCollapsed"
    >
      <span class="truncate text-sm">{{ __(link.label) }}</span>
    </Tooltip>
  </SidebarItem>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import { SidebarItem, Tooltip, sidebarCollapsedKey } from 'frappe-ui'
import { computed, inject } from 'vue'

defineProps({
  link: { type: Object, required: true },
  active: { type: Boolean, default: false },
})

const emit = defineEmits(['select'])

// Outside a Sidebar (the rail's section menu) a row is never collapsed.
const isCollapsed = inject(
  sidebarCollapsedKey,
  computed(() => false),
)
</script>
