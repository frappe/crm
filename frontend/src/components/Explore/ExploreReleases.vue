<template>
  <SettingsHeader
    :title="__('What’s new')"
    :description="__('New features and improvements in CRM.')"
  />
  <SettingsBody>
    <div class="explore-fade">
      <button
        v-for="release in releases"
        :key="release.id"
        class="group block w-full border-b border-outline-gray-1 py-6 text-left last:border-b-0 focus-visible:outline-none"
        @click="$emit('open', release.id)"
      >
        <span class="flex items-center gap-2 text-sm text-ink-gray-5">
          <span v-if="release.updated">{{ updatedOn(release) }}</span>
          <span
            v-if="highlighted.includes(release.id)"
            class="size-1.5 rounded-full bg-[var(--ink-gray-8)]"
            role="img"
            :aria-label="__('Unread')"
          />
        </span>
        <span
          class="mt-1.5 block text-lg-semibold text-ink-gray-8 transition-colors group-hover:text-ink-gray-9 group-focus-visible:underline group-focus-visible:underline-offset-4"
        >
          {{ release.title }}
        </span>
        <span class="mt-1 block text-p-base text-ink-gray-6">
          {{ release.summary }}
        </span>
        <ExploreCover
          v-if="release.media"
          :src="release.media"
          class="mt-4 rounded-5 border border-outline-gray-2"
        />
      </button>
    </div>
  </SettingsBody>
</template>

<script setup>
import { SettingsBody, SettingsHeader } from 'frappe-ui'
import ExploreCover from './ExploreCover.vue'
import { updatedOn } from './sections'

defineProps({
  releases: { type: Array, required: true },
  highlighted: { type: Array, default: () => [] },
})
defineEmits(['open'])
</script>
