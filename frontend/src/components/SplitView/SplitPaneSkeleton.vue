<!-- An open record while its page loads: the tab row, then the activity. -->
<template>
  <div
    data-split-skeleton
    class="flex h-full flex-col overflow-hidden"
    aria-busy="true"
  >
    <div
      class="flex h-11 shrink-0 items-center gap-6 border-b border-outline-gray-1 px-5"
    >
      <Skeleton v-for="index in 6" :key="index" class="h-3 w-16 rounded-1" />
    </div>
    <div class="flex flex-col gap-6 px-10 py-8">
      <Skeleton class="h-4 w-24 rounded-1" />
      <div v-for="index in 5" :key="index" class="flex items-start gap-3">
        <Skeleton class="size-7 shrink-0 rounded-full" />
        <div class="flex flex-1 flex-col gap-2">
          <Skeleton
            class="h-3 rounded-1"
            :class="index % 2 ? 'w-1/3' : 'w-1/2'"
          />
          <Skeleton class="h-2.5 w-1/4 rounded-1" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { Skeleton } from 'frappe-ui'
</script>
