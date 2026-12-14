<!-- The editing area while a part's layout loads, in the part's own shape, so nothing jumps when it draws. -->
<template>
  <div
    v-if="isForm"
    class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 pb-10 pt-5"
  >
    <div v-for="section in 2" :key="section" class="flex flex-col gap-2">
      <div class="flex h-9 items-center">
        <Skeleton class="h-4 w-32" />
      </div>
      <div class="flex gap-6">
        <div
          v-for="column in 3"
          :key="column"
          class="flex flex-1 flex-col gap-4 py-1.5"
        >
          <div v-for="row in 3" :key="row" class="flex flex-col gap-1.5">
            <Skeleton class="h-3 w-20" />
            <Skeleton class="h-8 w-full" />
          </div>
        </div>
      </div>
    </div>
  </div>
  <div v-else class="mx-auto flex w-[380px] flex-col gap-4 px-4 pb-10 pt-5">
    <div v-for="section in 2" :key="section" class="flex flex-col">
      <div class="flex h-9 items-center">
        <Skeleton class="h-4 w-32" />
      </div>
      <div v-for="row in 5" :key="row" class="flex h-9 items-center gap-2">
        <Skeleton class="h-3 w-28" />
        <Skeleton class="ml-[30px] h-3 w-36" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { Skeleton } from 'frappe-ui'

defineProps({
  /** A form part (Details, Quick entry, …) or the Side panel. */
  isForm: { type: Boolean, required: true },
})
</script>
