<template>
  <div class="flex flex-col h-full w-full text-ink-gray-8">
    <!-- Header -->
    <div
      class="flex justify-between items-start p-8 text-ink-gray-8 max-sm:hidden"
    >
      <div class="flex flex-col gap-1">
        <slot name="title">
          <h2 class="flex gap-2 text-2xl-semibold leading-none h-5">
            {{ title }}
          </h2>
        </slot>
        <slot
          v-if="Boolean($slots['description']) || Boolean(description)"
          name="description"
        >
          <p class="text-p-base text-ink-gray-6">
            {{ description }}
          </p>
        </slot>
      </div>
      <slot v-if="Boolean($slots['header-actions'])" name="header-actions" />
    </div>
    <div
      v-if="Boolean($slots['header-bottom'])"
      class="p-8 pt-0 max-sm:p-4 max-sm:pb-0"
    >
      <slot name="header-bottom" />
    </div>
    <!-- A child marked h-full fills the rest of the box. The inner div only has
         a min height, so h-full alone would not resolve. -->
    <ScrollArea
      class="min-h-0 flex-1"
      viewportClass="p-8 pt-0 max-sm:p-4 [&>div]:flex [&>div]:min-h-full [&>div]:flex-col [&>div>.h-full]:flex-1"
    >
      <slot name="content" />
    </ScrollArea>
  </div>
</template>

<script setup>
import { ScrollArea } from 'frappe-ui'

defineProps({
  title: { type: String, default: '' },
  description: { type: String, default: '' },
})
</script>
