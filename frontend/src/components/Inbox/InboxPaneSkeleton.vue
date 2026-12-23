<!-- The Inbox pane while its messages load: the open thread's shape, its title and facts, the earlier emails' line, then the latest email. -->
<template>
  <div
    class="flex w-full flex-col pt-4"
    :class="isPhone ? 'px-4' : 'px-5'"
    aria-busy="true"
  >
    <div class="flex h-7 items-center">
      <Skeleton class="h-4 w-56 rounded-1" />
    </div>
    <div class="mt-0.5 flex h-6 items-center gap-2">
      <Skeleton class="size-5 rounded-full" />
      <Skeleton class="h-2.5 w-36 rounded-1" />
    </div>
    <div class="mt-3 flex h-10 items-center gap-3">
      <Skeleton class="mx-1 size-4 rounded-1" />
      <Skeleton class="h-2.5 w-28 rounded-1" />
      <Skeleton class="ml-auto h-2.5 w-20 rounded-1" />
    </div>
    <div class="ml-9 border-t border-outline-gray-1" />
    <div class="mt-1.5 flex h-7 items-center gap-3">
      <Skeleton class="size-6 rounded-full" />
      <Skeleton class="h-2.5 w-40 rounded-1" />
      <Skeleton class="ml-auto h-2.5 w-24 rounded-1" />
    </div>
    <div class="mt-5 flex flex-col gap-3">
      <Skeleton
        v-for="width in ['100%', '92%', '96%', '40%']"
        :key="width"
        class="h-2.5 rounded-1"
        :style="{ width }"
      />
    </div>
  </div>
</template>

<script setup>
import { isPhone } from '@/composables/phone'
import { Skeleton } from 'frappe-ui'
</script>
