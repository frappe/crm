<template>
  <SettingsHeader
    :title="__('Explore CRM')"
    :description="__('Learn what CRM can do and what changed lately.')"
  />
  <SettingsBody>
    <div class="explore-fade">
      <button
        v-if="featured"
        class="group mt-6 block w-full overflow-hidden rounded-5 border border-outline-gray-2 text-left transition-colors hover:border-outline-gray-3 focus-visible:border-outline-gray-4 focus-visible:outline-none"
        @click="$emit('open', featured.id)"
      >
        <ExploreCover
          :src="featured.media"
          class="border-b border-outline-gray-2"
        />
        <span class="flex items-center gap-4 px-4 py-3.5">
          <span class="min-w-0">
            <span class="block text-sm text-ink-gray-5">
              {{ isPage(featured) ? __('Recently updated') : __('New in CRM') }}
            </span>
            <span class="mt-1 block text-lg-semibold text-ink-gray-9">
              {{ entryTitle(featured) }}
            </span>
            <span class="mt-0.5 block text-p-sm text-ink-gray-6">
              {{ featured.summary }}
            </span>
          </span>
          <span
            class="lucide-arrow-right ml-auto size-4 shrink-0 text-ink-gray-4 transition group-hover:translate-x-0.5 group-hover:text-ink-gray-7"
            aria-hidden="true"
          />
        </span>
      </button>

      <template v-if="firstSteps.length">
        <div class="explore-section-head">
          <h3>{{ __('Start here') }}</h3>
          <Button
            variant="ghost"
            size="sm"
            :label="__('All setup guides')"
            class="-mr-2"
            @click="$emit('tab', 'Getting Started')"
          />
        </div>
        <ExploreRow
          v-for="entry in firstSteps"
          :key="entry.id"
          :title="entry.title"
          @open="$emit('open', entry.id)"
        >
          <template #prefix>
            <span :class="sectionIcon(entry.section)" class="size-4" />
          </template>
        </ExploreRow>
      </template>

      <template v-if="recent.length">
        <h3 class="explore-section-head">{{ __('Recently updated') }}</h3>
        <ExploreRow
          v-for="entry in recent"
          :key="entry.id"
          :title="entryTitle(entry)"
          @open="$emit('open', entry.id)"
        >
          <template #prefix>
            <span :class="sectionIcon(entry.section)" class="size-4" />
          </template>
          <template #suffix>{{ updatedOn(entry) }}</template>
        </ExploreRow>
      </template>
    </div>
  </SettingsBody>
</template>

<script setup>
import { computed } from 'vue'
import { Button, SettingsBody, SettingsHeader } from 'frappe-ui'
import ExploreCover from './ExploreCover.vue'
import ExploreRow from './ExploreRow.vue'
import { entryTitle, isPage, sectionIcon, updatedOn } from './sections'

const FIRST_STEPS = [
  'setup-guide/your-first-steps-with-frappe-crm',
  'data-import',
  'inviting-your-team',
]

const props = defineProps({
  entries: { type: Array, required: true },
})
defineEmits(['open', 'tab'])

const byDate = computed(() =>
  props.entries
    .filter((e) => isPage(e) && e.updated && !FIRST_STEPS.includes(e.id))
    .sort((a, b) => b.updated.localeCompare(a.updated)),
)
const latestRelease = computed(() => props.entries.find((e) => !isPage(e)))
const featured = computed(() =>
  [latestRelease.value, ...byDate.value].find((e) => e?.media),
)
const recent = computed(() =>
  byDate.value.filter((e) => e.id !== featured.value?.id).slice(0, 4),
)
const firstSteps = computed(() =>
  FIRST_STEPS.map((id) => props.entries.find((e) => e.id === id)).filter(
    Boolean,
  ),
)
</script>
