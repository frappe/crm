<!-- A rail cell's menu: the section's name, then its pages as sidebar rows with labels. -->
<template>
  <div class="flex w-52 flex-col gap-1 p-1.5" role="group" :aria-label="name">
    <h3 class="flex h-7 items-center px-2 text-sm text-ink-gray-5">
      <span class="truncate">{{ name }}</span>
    </h3>
    <AppSidebarLink
      v-for="link in links"
      :key="link.key"
      :link="link"
      :active="activeItem === link.key"
      @select="(event, key) => emit('select', event, key)"
    />
  </div>
</template>

<script setup>
import AppSidebarLink from '@/components/Layouts/AppSidebarLink.vue'
import { sidebarCollapsedKey } from 'frappe-ui'
import { computed, provide } from 'vue'

defineProps({
  name: { type: String, required: true },
  links: { type: Array, required: true },
  activeItem: { type: [String, Number], default: null },
})

const emit = defineEmits(['select'])

// The menu sits under the collapsed rail in the component tree, but its rows show their labels.
provide(
  sidebarCollapsedKey,
  computed(() => false),
)
</script>
