<!-- A phone record page's header: back to the list view it was opened from, else the doctype's list, and the record's status. -->
<template>
  <LayoutHeader>
    <template #left-header>
      <RouterLink
        v-if="back.route"
        :to="back.route"
        class="flex min-w-0 items-center gap-0.5 rounded-4 py-1 pl-0.5 pr-1.5 text-base text-ink-gray-6 hover:bg-surface-gray-2"
      >
        <span class="lucide-chevron-left size-4 shrink-0" aria-hidden="true" />
        <span class="truncate">{{ back.label }}</span>
      </RouterLink>
    </template>
    <template #right-header>
      <slot name="status" />
    </template>
  </LayoutHeader>
</template>

<script setup>
import LayoutHeader from '@/components/LayoutHeader.vue'
import { getViewCrumb } from '@/composables/genericViewMenu'
import { getListViewOrigin } from '@/composables/listRecordRoute'
import { getDoctypeLabel, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
})

const listView = getListViewOrigin(useRoute().query)
const back = computed(
  () =>
    (listView.viewType && getViewCrumb(props.doctype, listView)) || {
      label: getDoctypeLabel(props.doctype),
      route: getDoctypeRoute(props.doctype),
    },
)
</script>
