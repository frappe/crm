<template>
  <div class="flex min-w-0 items-center gap-1">
    <div class="flex min-w-0 items-center gap-1 overflow-hidden">
      <span
        v-for="tag in visible"
        :key="tag"
        :title="tag"
        class="inline-flex h-5 max-w-40 shrink-0 items-center rounded-md bg-surface-gray-2 px-1.5 text-sm text-ink-gray-7"
      >
        <span class="truncate">{{ tag }}</span>
      </span>
    </div>
    <Tooltip v-if="hidden.length" :text="hidden.join(', ')">
      <span class="shrink-0 text-sm text-ink-gray-6">
        {{ __('+{0} more', [String(hidden.length)]) }}
      </span>
    </Tooltip>
  </div>
</template>

<script setup>
import { Tooltip } from 'frappe-ui'
import { computed } from 'vue'

// Collapse only past VISIBLE + 1, so "+1 more" never stands in for the one tag it hides.
const VISIBLE = 3

const props = defineProps({
  tags: { type: Array, default: () => [] },
})

const visible = computed(() =>
  props.tags.length > VISIBLE + 1 ? props.tags.slice(0, VISIBLE) : props.tags,
)
const hidden = computed(() => props.tags.slice(visible.value.length))
</script>
