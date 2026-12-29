<template>
  <SettingsHeader
    :title="__('What’s new')"
    :description="__('New features and fixes in each release of CRM.')"
  />
  <SettingsBody>
    <article v-if="latest" class="explore-fade mt-6">
      <p v-if="latest.updated" class="text-sm text-ink-gray-5">
        {{ updatedOn(latest) }}
      </p>
      <h3 class="mt-1 text-2xl-semibold text-ink-gray-9">{{ latest.title }}</h3>
      <div v-if="state === 'loading'" class="mt-4 space-y-3" role="status">
        <span class="sr-only">{{ __('Loading…') }}</span>
        <Skeleton v-for="i in 4" :key="i" class="h-3.5 w-full rounded-1" />
      </div>
      <div v-else-if="state !== 'ready'" class="mt-4" role="status">
        <p class="text-base text-ink-gray-7">
          {{ __('Couldn’t load the release notes.') }}
        </p>
        <Button class="mt-3" :label="__('Try again')" @click="load" />
      </div>
      <div v-else class="mt-3">
        <ExplorePage
          :html="html"
          :entries="entries"
          @open="$emit('open', $event)"
        />
      </div>
    </article>
    <template v-if="earlier.length">
      <h3 class="explore-section-head">{{ __('Earlier releases') }}</h3>
      <ExploreRow
        v-for="release in earlier"
        :key="release.id"
        :title="release.title"
        :description="release.summary"
        @open="$emit('open', release.id)"
      />
    </template>
  </SettingsBody>
</template>

<script setup>
import { computed, ref } from 'vue'
import { Button, SettingsBody, SettingsHeader, Skeleton } from 'frappe-ui'
import { loadExploreEntry, markExploreReleaseRead } from '@/data/explore'
import { renderWikiPage } from '@/utils/wikiMarkdown'
import ExplorePage from './ExplorePage.vue'
import ExploreRow from './ExploreRow.vue'
import { isPage, updatedOn } from './sections'

const props = defineProps({
  entries: { type: Array, required: true },
})
defineEmits(['open'])

const releases = computed(() => props.entries.filter((e) => !isPage(e)))
const latest = computed(() => releases.value[0])
const earlier = computed(() => releases.value.slice(1))
const state = ref('loading')
const html = ref('')

load()

async function load() {
  if (!latest.value) return
  state.value = 'loading'
  try {
    const result = await loadExploreEntry(latest.value.id)
    html.value = renderWikiPage(result.markdown).html
    state.value = result.state
    if (state.value === 'ready') await markExploreReleaseRead(latest.value.id)
  } catch (error) {
    console.error('Could not load the CRM release notes', error)
    if (state.value === 'loading') state.value = 'unavailable'
  }
}
</script>
