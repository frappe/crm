<template>
  <Popover v-if="failures.length" align="start">
    <template #trigger>
      <Button variant="ghost" :label="__('See why')" />
    </template>
    <div class="flex max-h-80 w-[28rem] flex-col overflow-y-auto p-2">
      <div
        v-for="(failure, index) in failures"
        :key="index"
        class="flex min-h-10 items-center gap-3 px-2 text-base"
      >
        <span class="w-16 shrink-0 text-ink-gray-5">
          {{ failure.row ? __('Row {0}', [failure.row]) : '' }}
        </span>
        <span
          class="min-w-0 flex-1 truncate text-ink-gray-8"
          :title="failure.message"
        >
          {{ failure.message }}
        </span>
      </div>
    </div>
  </Popover>
</template>

<script setup>
import { getFailures } from './importResult'
import { Button, Popover } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  result: { type: Object, default: null },
})

const failures = computed(() => getFailures(props.result))
</script>
