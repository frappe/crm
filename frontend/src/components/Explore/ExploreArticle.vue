<template>
  <SettingsHeader>
    <div class="mb-4 flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        icon-left="lucide-arrow-left"
        :label="backLabel"
        class="-ml-2 mr-auto"
        @click="$emit('back')"
      />
      <Dropdown v-if="contents.length > 2" :options="contents" align="end">
        <Button
          variant="ghost"
          size="sm"
          icon-left="lucide-list"
          :label="__('On this page')"
        />
      </Dropdown>
      <Button
        variant="ghost"
        size="sm"
        icon-right="lucide-arrow-up-right"
        :label="__('Docs')"
        :href="`${DOCS_URL}/${id}`"
        target="_blank"
      />
      <Button
        v-if="action"
        variant="solid"
        size="sm"
        class="ml-1"
        :label="action.label"
        @click="$emit('run', action.run)"
      />
    </div>
    <template v-if="entry">
      <h2
        ref="heading"
        tabindex="-1"
        class="text-2xl-semibold text-ink-gray-9 focus-visible:outline-none"
      >
        {{ entryTitle(entry) }}
      </h2>
      <p class="mt-1.5 pb-3 text-sm text-ink-gray-5">{{ meta }}</p>
    </template>
  </SettingsHeader>
  <SettingsBody>
    <div v-if="state === 'loading'" class="mt-2 space-y-3" role="status">
      <span class="sr-only">{{ __('Loading…') }}</span>
      <Skeleton class="h-3.5 w-full rounded-1" />
      <Skeleton class="h-3.5 w-2/3 rounded-1" />
      <Skeleton class="h-72 w-full rounded-5" />
    </div>
    <div v-else-if="state !== 'ready'" class="mt-2" role="status">
      <p class="text-base text-ink-gray-7">{{ problem }}</p>
      <Button
        v-if="state === 'unavailable'"
        class="mt-3"
        :label="__('Try again')"
        @click="load"
      />
    </div>
    <div v-else class="explore-fade mt-2">
      <ExplorePage
        ref="copy"
        :html="page.html"
        :entries="entries"
        @open="$emit('open', $event)"
      />
      <nav
        v-if="previous || next"
        class="mt-10 flex border-t border-outline-gray-1 pt-4"
        :aria-label="__('More pages')"
      >
        <button
          v-if="previous"
          class="group flex flex-col gap-1.5 text-left"
          @click="$emit('open', previous.id)"
        >
          <span class="text-sm text-ink-gray-5">{{ __('Previous') }}</span>
          <span
            class="text-base-medium text-ink-gray-8 transition-colors group-hover:text-ink-gray-9"
            >{{ previous.title }}</span
          >
        </button>
        <button
          v-if="next"
          class="group ml-auto flex flex-col items-end gap-1.5 text-right"
          @click="$emit('open', next.id)"
        >
          <span class="text-sm text-ink-gray-5">{{ __('Next') }}</span>
          <span
            class="text-base-medium text-ink-gray-8 transition-colors group-hover:text-ink-gray-9"
            >{{ next.title }}</span
          >
        </button>
      </nav>
    </div>
  </SettingsBody>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import {
  Button,
  Dropdown,
  SettingsBody,
  SettingsHeader,
  Skeleton,
} from 'frappe-ui'
import {
  DOCS_URL,
  loadExploreEntry,
  markExploreReleaseRead,
} from '@/data/explore'
import { renderWikiPage } from '@/utils/wikiMarkdown'
import ExplorePage from './ExplorePage.vue'
import { entryTitle, updatedOn } from './sections'
import { useEntryAction } from './useEntryAction'

const props = defineProps({
  id: { type: String, required: true },
  entries: { type: Array, required: true },
  backLabel: { type: String, required: true },
})
defineEmits(['back', 'open', 'run'])

const state = ref('loading')
const page = ref({ html: '', headings: [] })
const heading = ref(null)
const copy = ref(null)
const action = useEntryAction(props.id)

const entry = computed(() => props.entries.find((e) => e.id === props.id))
const meta = computed(() =>
  [
    entry.value.section,
    entry.value.updated && __('Updated {0}', [updatedOn(entry.value)]),
  ]
    .filter(Boolean)
    .join(' · '),
)
const siblings = computed(() =>
  props.entries.filter((e) => e.section === entry.value?.section),
)
const position = computed(() => siblings.value.indexOf(entry.value))
const previous = computed(() => siblings.value[position.value - 1])
const next = computed(() => siblings.value[position.value + 1])
const contents = computed(() =>
  page.value.headings.map(({ id, label }) => ({
    label,
    onClick: () => copy.value.scrollTo(id),
  })),
)
const problem = computed(() =>
  state.value === 'missing'
    ? __('This page is no longer in the docs.')
    : __('Couldn’t load this page.'),
)

watch(heading, (el) => el?.focus({ preventScroll: true }), { flush: 'post' })
load()

async function load() {
  state.value = 'loading'
  try {
    const result = await loadExploreEntry(props.id)
    page.value = renderWikiPage(result.markdown)
    state.value = result.state
    if (result.entry?.kind === 'release') markRead()
  } catch (error) {
    console.error('Could not load Explore CRM page', error)
    state.value = 'unavailable'
  }
}

function markRead() {
  markExploreReleaseRead(props.id).catch((error) =>
    console.error('Could not mark CRM release as read', error),
  )
}
</script>
