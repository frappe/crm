<!-- What a desktop record page draws while its record loads: the tab row, a form and the side panel. -->
<template>
  <div class="flex h-full min-h-0 flex-1" :aria-label="__('Loading')">
    <div class="flex min-w-0 flex-1 flex-col">
      <div class="flex h-[45px] items-center gap-7.5 border-b px-5">
        <Skeleton
          v-for="width in TAB_WIDTHS"
          :key="width"
          class="h-4 rounded"
          :class="width"
        />
      </div>
      <div
        class="mx-auto grid w-full max-w-3xl grid-cols-2 gap-x-4 gap-y-6 px-5 py-6"
      >
        <div v-for="field in 8" :key="field" class="flex flex-col gap-2">
          <Skeleton class="h-3 w-24 rounded" />
          <Skeleton class="h-7 rounded" />
        </div>
      </div>
    </div>
    <div class="flex w-[380px] shrink-0 flex-col border-l">
      <div class="flex flex-col gap-3 border-b p-4">
        <Skeleton class="h-5 w-48 rounded" />
        <Skeleton class="h-3.5 w-24 rounded" />
        <div class="flex gap-1">
          <Skeleton class="h-7 w-20 rounded" />
          <Skeleton class="h-7 w-24 rounded" />
          <Skeleton v-for="icon in 3" :key="icon" class="size-7 rounded" />
        </div>
      </div>
      <div class="flex flex-col gap-4 p-4">
        <div v-for="row in 4" :key="row" class="flex items-center gap-4">
          <Skeleton class="h-3.5 w-24 rounded" />
          <Skeleton class="h-3.5 flex-1 rounded" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { Skeleton } from 'frappe-ui'

const TAB_WIDTHS = ['w-16', 'w-16', 'w-14', 'w-24']
</script>
