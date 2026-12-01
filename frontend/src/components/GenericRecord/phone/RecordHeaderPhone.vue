<!-- A phone record page's header: back to the doctype's list, and the record's status. -->
<template>
  <LayoutHeader>
    <template #left-header>
      <RouterLink
        v-if="listRoute"
        :to="listRoute"
        class="flex min-w-0 items-center gap-0.5 rounded-4 py-1 pl-0.5 pr-1.5 text-base text-ink-gray-6 hover:bg-surface-gray-2"
      >
        <span class="lucide-chevron-left size-4 shrink-0" aria-hidden="true" />
        <span class="truncate">{{ getDoctypeLabel(doctype) }}</span>
      </RouterLink>
    </template>
    <template #right-header>
      <slot name="status" />
    </template>
  </LayoutHeader>
</template>

<script setup>
import LayoutHeader from '@/components/LayoutHeader.vue'
import { getDoctypeLabel, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { computed } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
})

const listRoute = computed(() => getDoctypeRoute(props.doctype))
</script>
