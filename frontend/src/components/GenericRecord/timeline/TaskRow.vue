<!-- A task's card, with its status. It opens the task in its dialog, over the record. -->
<template>
  <button
    type="button"
    class="flex w-full items-center gap-2 rounded-5 border bg-surface-base p-3 text-start hover:bg-surface-gray-1"
    @click="router.push(getDoctypeRoute('CRM Task', activity.data.name))"
  >
    <span class="text-base text-ink-gray-8">{{ activity.data.title }}</span>
    <Badge
      v-if="activity.data.status"
      :label="__(activity.data.status)"
      theme="gray"
      variant="subtle"
    />
  </button>
</template>

<script setup>
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Badge } from 'frappe-ui'
import { useRouter } from 'vue-router'

defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const router = useRouter()
</script>
