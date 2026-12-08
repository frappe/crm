<!-- Small gray tags after a record's title, such as a converted lead's "Converted", which opens its deal. -->
<template>
  <component
    :is="tag.onClick ? 'button' : 'span'"
    v-for="tag in shown"
    :key="tag.label"
    :type="tag.onClick ? 'button' : undefined"
    class="inline-flex h-5 shrink-0 items-center rounded-md bg-surface-gray-2 px-1.5 text-sm text-ink-gray-6"
    :class="{
      'hover:bg-surface-gray-3 hover:text-ink-gray-8': tag.onClick,
    }"
    @click.stop.prevent="tag.onClick?.(record)"
  >
    {{ tag.label }}
  </component>
</template>

<script setup>
import { getRecordTags } from '@/utils/listSwitches'
import { computed } from 'vue'

const props = defineProps({
  // [{ label, condition(record), onClick(record) }]
  tags: { type: Array, default: () => [] },
  record: { type: Object, required: true },
})

const shown = computed(() => getRecordTags(props.tags, props.record))
</script>
