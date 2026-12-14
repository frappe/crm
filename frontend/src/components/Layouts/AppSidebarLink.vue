<template>
  <SidebarItem
    :route="link.to"
    :href="link.href"
    :target="link.newTab ? '_blank' : undefined"
    :rel="link.newTab ? 'noopener noreferrer' : undefined"
    :label="label"
    :active="active"
    @click="!link.href && emit('select', $event, link.key)"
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
  </SidebarItem>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import { SidebarItem, Tooltip, sidebarCollapsedKey } from 'frappe-ui'
import { computed, inject } from 'vue'

const props = defineProps({
  link: { type: Object, required: true },
  active: { type: Boolean, default: false },
})

const emit = defineEmits(['select'])

// `verbatim` is for text a user wrote, such as a chat's title: it is not a string of the app.
const label = computed(() =>
  props.link.verbatim ? props.link.label : __(props.link.label),
)

// Outside a Sidebar (the rail's section menu) a row is never collapsed.
const isCollapsed = inject(
  sidebarCollapsedKey,
  computed(() => false),
)
</script>
