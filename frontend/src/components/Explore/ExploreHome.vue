<template>
  <SettingsHeader
    :title="__('Explore CRM')"
    :description="__('Learn what CRM can do and what changed lately.')"
  />
  <SettingsBody>
    <div class="explore-fade">
      <button
        v-if="latest"
        class="group mt-6 block w-full overflow-hidden rounded-5 border border-outline-gray-2 text-left transition-colors hover:border-outline-gray-3 focus-visible:outline-none focus-visible:border-outline-gray-4"
        @click="$emit('open', latest.id)"
      >
        <img
          v-if="latest.media"
          :src="latest.media"
          :alt="latest.media_alt"
          referrerpolicy="no-referrer"
          class="h-48 w-full border-b border-outline-gray-2 bg-surface-gray-1 object-cover"
        />
        <div class="flex items-center gap-4 px-4 py-3.5">
          <div class="min-w-0">
            <div class="text-sm text-ink-gray-5">
              {{ __('New in {0}', [latest.since]) }}
            </div>
            <div class="mt-0.5 text-lg-semibold tracking-tight text-ink-gray-9">
              {{ latest.title }}
            </div>
            <div class="mt-0.5 text-p-sm text-ink-gray-6">
              {{ latest.summary }}
            </div>
          </div>
          <span
            class="lucide-arrow-right ml-auto size-4 shrink-0 text-ink-gray-4 transition group-hover:translate-x-0.5 group-hover:text-ink-gray-7"
            aria-hidden="true"
          />
        </div>
      </button>

      <template v-if="suggested.length">
        <h3 class="explore-section-head">{{ __('Suggested for you') }}</h3>
        <ExploreRow
          v-for="entry in suggested"
          :key="entry.id"
          :title="entry.title"
          :description="entry.summary"
          @open="$emit('open', entry.id)"
        >
          <template #prefix
            ><span :class="entryIcon(entry)" class="size-4"
          /></template>
        </ExploreRow>
      </template>

      <template v-if="guides.length">
        <div class="explore-section-head">
          <h3>{{ __('Continue learning') }}</h3>
          <Button
            variant="ghost"
            size="sm"
            :label="__('All guides')"
            class="-mr-2"
            @click="$emit('tab', 'guides')"
          />
        </div>
        <ExploreRow
          v-for="entry in guides"
          :key="entry.id"
          :title="entry.title"
          @open="$emit('open', entry.id)"
        >
          <template #prefix><span class="lucide-book-open size-4" /></template>
        </ExploreRow>
      </template>
    </div>
  </SettingsBody>
</template>

<script setup>
import { computed } from 'vue'
import { Button, SettingsBody, SettingsHeader } from 'frappe-ui'
import ExploreRow from './ExploreRow.vue'
import { entryIcon } from './topics'

const props = defineProps({
  entries: { type: Array, required: true },
})
defineEmits(['open', 'tab'])

const latest = computed(() => props.entries.find((e) => e.kind === 'release'))
const guides = computed(() =>
  props.entries.filter((e) => e.kind === 'guide').slice(0, 4),
)
const suggested = computed(() => {
  const features = props.entries.filter((e) => e.kind === 'feature')
  const related = (latest.value?.related || [])
    .map((id) => features.find((e) => e.id === id))
    .filter(Boolean)
  return (related.length ? related : features).slice(0, 3)
})
</script>
