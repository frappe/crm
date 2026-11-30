<template>
  <div class="flex flex-col gap-8 px-4 pb-10 pt-4 sm:px-10 sm:pt-8">
    <div class="text-2xl-semibold text-ink-gray-8 max-sm:hidden">
      {{ __('Connections') }}
    </div>
    <section
      v-for="group in groups"
      :key="group.doctype"
      class="flex flex-col gap-2"
    >
      <div class="flex items-center gap-2">
        <h3 class="text-base-semibold text-ink-gray-8">
          {{ __(group.doctype) }}
        </h3>
        <span class="text-sm text-ink-gray-5">{{ group.records.length }}</span>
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
defineProps({
  groups: { type: Array, required: true },
})
</script>
