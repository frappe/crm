<template>
  <!-- what Flow drafts, one row per step that takes a draft part, in step order -->
  <div
    class="-mx-2 flex flex-col pt-2"
    role="status"
    :aria-label="__('Drafting your CRM')"
  >
    <DraftRow
      v-for="row in rows"
      :key="row.key"
      :label="row.label"
      :line="row.line"
    >
      <template #icon>
        <LoadingIndicator
          v-if="row.state === 'working'"
          class="size-4 text-ink-gray-5"
        />
        <span
          v-else
          class="size-4"
          :class="
            row.state === 'done'
              ? 'lucide-check text-ink-green-3'
              : 'lucide-circle text-ink-gray-4'
          "
          aria-hidden="true"
        />
      </template>
    </DraftRow>
  </div>
</template>

<script setup>
import DraftRow from './DraftRow.vue'
import { getDraftingRows } from './reviewRows'
import { LoadingIndicator } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  // the stored draft's parts (get_setup_draft)
  parts: { type: Object, default: () => ({}) },
  // Flow is drafting: the parts not in yet are working, else waiting
  working: { type: Boolean, default: false },
})

const rows = computed(() => getDraftingRows(props.parts, props.working))
</script>
