<!-- The Inbox pane while its messages load: the thread's shape, a subject label, two folded cards, an open one. -->
<template>
  <div
    class="flex w-full flex-col gap-2 pt-5"
    :class="isPhone ? 'px-3' : 'px-5'"
    aria-busy="true"
  >
    <Skeleton class="mb-1 h-3.5 w-48 rounded-1" />
    <div
      v-for="width in [220, 160]"
      :key="width"
      class="flex h-12 items-center gap-3 rounded-6 border border-outline-gray-2 px-4"
    >
      <Skeleton class="size-6 rounded-full" />
      <Skeleton class="h-2.5 w-24 rounded-1" />
      <Skeleton class="h-2.5 rounded-1" :style="{ width: `${width}px` }" />
      <span class="flex-1" />
      <Skeleton class="h-2.5 w-10 rounded-1" />
    </div>
    <div
      class="flex flex-col gap-4 rounded-6 border border-outline-gray-2 px-4 py-3"
    >
      <div class="flex items-center gap-3">
        <Skeleton class="size-10 rounded-full" />
        <div class="flex flex-col gap-2">
          <Skeleton class="h-2.5 w-32 rounded-1" />
          <Skeleton class="h-2.5 w-48 rounded-1" />
        </div>
      </div>
      <Skeleton class="h-2.5 w-full rounded-1" />
      <Skeleton class="h-2.5 w-4/5 rounded-1" />
    </div>
  </div>
</template>

<script setup>
import { isPhone } from '@/composables/phone'
import { Skeleton } from 'frappe-ui'
</script>
