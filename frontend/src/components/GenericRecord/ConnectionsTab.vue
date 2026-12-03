<template>
  <div
    class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-3 pb-10 pt-5 sm:px-5"
  >
    <section
      v-for="group in groups"
      :key="group.doctype"
      class="flex flex-col gap-2"
    >
      <div class="flex items-center gap-2">
        <h3 class="text-base-semibold text-ink-gray-8">
          {{ __(group.doctype) }}
        </h3>
        <span class="text-sm text-ink-gray-5">
          {{ getCountLabel(group) }}
        </span>
      </div>
      <div class="divide-y rounded-4 border">
        <RouterLink
          v-for="record in group.records"
          :key="record.reference_docname"
          :to="record.route"
          class="flex h-10 items-center gap-3 px-3 hover:bg-surface-gray-1"
        >
          <span class="min-w-0 flex-1 truncate text-base text-ink-gray-8">
            {{ record.title }}
          </span>
          <span
            v-if="record.title !== record.reference_docname"
            class="shrink-0 text-sm text-ink-gray-5"
          >
            {{ record.reference_docname }}
          </span>
        </RouterLink>
      </div>
    </section>
  </div>
</template>

<script setup>
import { getCountLabel } from '@/utils/connections'

defineProps({
  groups: { type: Array, required: true },
})
</script>
