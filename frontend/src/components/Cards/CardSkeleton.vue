<!-- A card while the first page loads, in the card's shape: title, subtitle,
     three body lines and the footer. `index` varies the line widths. -->
<template>
  <div
    class="flex flex-col gap-2 rounded-6 border border-outline-gray-1 px-4 pb-3 pt-3.5"
  >
    <div class="flex flex-col gap-1.5">
      <div class="flex h-5 items-center">
        <Skeleton
          class="h-3.5"
          :style="{ width: `${45 + ((index * 17) % 40)}%` }"
        />
      </div>
      <div class="flex h-5 items-center">
        <Skeleton class="h-3 w-28" />
      </div>
    </div>
    <div class="flex flex-col">
      <div v-for="line in 3" :key="line" class="flex h-[21px] items-center">
        <Skeleton
          class="h-3"
          :style="{ width: line < 3 ? '100%' : `${40 + ((index * 23) % 45)}%` }"
        />
      </div>
    </div>
    <div class="flex h-[30px] items-end justify-between pt-1.5">
      <div class="flex items-center gap-2">
        <Skeleton class="size-5 rounded-full" />
        <Skeleton class="h-3 w-20" />
      </div>
      <Skeleton class="h-3 w-14" />
    </div>
  </div>
</template>

<script setup>
import { Skeleton } from 'frappe-ui'

defineProps({
  index: { type: Number, default: 1 },
})
</script>
