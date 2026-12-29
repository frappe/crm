<template>
  <SettingsHeader :title="title" :description="description" />
  <SettingsBody>
    <div class="explore-fade mt-4">
      <ExploreRow
        v-for="entry in entries"
        :key="entry.id"
        :title="entry.title"
        :description="entry.summary"
        @open="$emit('open', entry.id)"
      >
        <template v-if="searching" #prefix>
          <span :class="sectionIcon(entry.section)" class="size-4" />
        </template>
        <template v-if="searching" #suffix>{{ entry.section }}</template>
      </ExploreRow>
      <div
        v-if="!entries.length"
        class="flex flex-col items-center gap-1.5 py-12 text-sm text-ink-gray-5"
        role="status"
      >
        <span class="lucide-search-x size-5 text-ink-gray-4" />
        <span class="text-ink-gray-7">{{ __('No pages found') }}</span>
        <span>
          {{ __('Try a feature or a task, like “import” or “email”.') }}
        </span>
      </div>
    </div>
  </SettingsBody>
</template>

<script setup>
import { SettingsBody, SettingsHeader } from 'frappe-ui'
import ExploreRow from './ExploreRow.vue'
import { sectionIcon } from './sections'

defineProps({
  title: { type: String, required: true },
  description: { type: String, required: true },
  entries: { type: Array, required: true },
  searching: { type: Boolean, default: false },
})
defineEmits(['open'])
</script>
