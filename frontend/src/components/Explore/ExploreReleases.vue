<template>
  <SettingsHeader
    :title="__('What’s new')"
    :description="__('New features, improvements and fixes.')"
  />
  <SettingsBody>
    <div class="explore-fade">
      <button
        v-for="release in releases"
        :key="release.id"
        class="group block w-full border-b border-outline-gray-1 py-6 text-left last:border-b-0 focus-visible:outline-none"
        @click="$emit('open', release.id)"
      >
        <div class="flex items-center gap-2 text-sm text-ink-gray-5">
          <span class="tabular-nums">{{
            __('Release {0}', [release.since])
          }}</span>
          <span
            v-if="highlighted.includes(release.id)"
            class="size-1.5 rounded-full bg-[var(--ink-gray-8)]"
            role="img"
            :aria-label="__('Unread')"
          />
        </div>
        <h3
          class="mb-1 mt-2 text-lg-semibold tracking-tight text-ink-gray-9 group-focus-visible:underline group-focus-visible:underline-offset-4"
        >
          {{ release.title }}
        </h3>
        <p class="text-p-base text-ink-gray-6">{{ release.summary }}</p>
        <span
          class="mt-3 inline-flex items-center gap-1 text-sm-medium text-ink-gray-6 transition-colors group-hover:text-ink-gray-9"
        >
          {{ __('Read more') }}
          <span class="lucide-arrow-right size-3.5" aria-hidden="true" />
        </span>
      </button>
      <p
        v-if="!releases.length"
        class="py-12 text-center text-sm text-ink-gray-5"
        role="status"
      >
        {{ __('No release notes for your version yet.') }}
      </p>
    </div>
  </SettingsBody>
</template>

<script setup>
import { computed } from 'vue'
import { SettingsBody, SettingsHeader } from 'frappe-ui'

const props = defineProps({
  entries: { type: Array, required: true },
  highlighted: { type: Array, default: () => [] },
})
defineEmits(['open'])

const releases = computed(() =>
  props.entries.filter((e) => e.kind === 'release'),
)
</script>
