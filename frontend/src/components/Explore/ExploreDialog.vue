<template>
  <SettingsDialog
    v-model:open="exploreOpen"
    :tab="tab"
    size="5xl"
    :keyboard-shortcut="false"
    @update:tab="selectTab"
  >
    <template #title>{{ __('Explore CRM') }}</template>
    <template #description>
      {{ __('Features, guides and release notes for CRM.') }}
    </template>
    <SettingsSidebar>
      <TextInput
        v-model="query"
        size="sm"
        type="search"
        :placeholder="__('Search')"
        :aria-label="__('Search the docs')"
        class="-mb-1"
        @update:model-value="onSearch"
        @keydown.stop
      >
        <template #prefix>
          <span class="lucide-search size-3.5 text-ink-gray-5" />
        </template>
      </TextInput>
      <SettingsNavGroup>
        <SettingsNavItem value="home" @click="detail = null">
          <template #prefix><span class="lucide-house size-4" /></template>
          {{ __('Home') }}
        </SettingsNavItem>
        <SettingsNavItem
          v-if="releases.length"
          value="new"
          @click="detail = null"
        >
          <template #prefix><span class="lucide-sparkles size-4" /></template>
          {{ __('What’s new') }}
          <template v-if="unreadExploreReleases.length" #suffix>
            <span
              class="h-[18px] min-w-[18px] rounded-full bg-surface-gray-3 px-1.5 text-center text-xs font-medium leading-[18px] text-ink-gray-7"
              :aria-label="__('{0} unread', [unreadExploreReleases.length])"
            >
              {{ unreadExploreReleases.length }}
            </span>
          </template>
        </SettingsNavItem>
      </SettingsNavGroup>
      <SettingsNavGroup v-if="sections.length" :label="__('Learn')">
        <SettingsNavItem
          v-for="section in sections"
          :key="section.name"
          :value="section.name"
          @click="detail = null"
        >
          <template #prefix>
            <span :class="section.icon" class="size-4" />
          </template>
          {{ section.name }}
        </SettingsNavItem>
      </SettingsNavGroup>
      <ExploreUpdateNote v-if="exploreUpdate" v-bind="exploreUpdate" />
    </SettingsSidebar>

    <SettingsContent>
      <SettingsPanel v-for="panel in panels" :key="panel" :value="panel">
        <ExploreStatus
          v-if="!entries.length"
          :loading="loading"
          @retry="load"
        />
        <ExploreArticle
          v-else-if="detail"
          :id="detail"
          :key="detail"
          :entries="entries"
          :back-label="labels[panel] || panel"
          @back="detail = null"
          @open="detail = $event"
          @run="run"
        />
        <ExploreHome
          v-else-if="panel === 'home'"
          :entries="entries"
          @open="detail = $event"
          @tab="selectTab"
        />
        <ExploreReleases
          v-else-if="panel === 'new'"
          :releases="releases"
          :highlighted="highlighted"
          @open="detail = $event"
        />
        <ExploreList
          v-else-if="panel === 'search'"
          searching
          :title="__('Search')"
          :description="resultCount"
          :entries="results"
          @open="detail = $event"
        />
        <ExploreList
          v-else
          v-bind="sectionList(panel)"
          @open="detail = $event"
        />
      </SettingsPanel>
    </SettingsContent>
  </SettingsDialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import {
  SettingsContent,
  SettingsDialog,
  SettingsNavGroup,
  SettingsNavItem,
  SettingsPanel,
  SettingsSidebar,
  TextInput,
} from 'frappe-ui'
import {
  exploreEntries,
  exploreEntryId,
  exploreOpen,
  exploreUpdate,
  loadExploreCatalog,
  markExploreReleaseRead,
  unreadExploreReleases,
} from '@/data/explore'
import ExploreArticle from './ExploreArticle.vue'
import ExploreHome from './ExploreHome.vue'
import ExploreList from './ExploreList.vue'
import ExploreReleases from './ExploreReleases.vue'
import ExploreStatus from './ExploreStatus.vue'
import ExploreUpdateNote from './ExploreUpdateNote.vue'
import { searchExplore } from '@/utils/exploreSearch'
import { isPage, sectionsOf } from './sections'

const labels = {
  home: __('Home'),
  new: __('What’s new'),
  search: __('Search'),
}

const tab = ref('home')
const detail = ref(null)
const query = ref('')
const loading = ref(true)
const highlighted = ref([])
const entries = computed(() => exploreEntries.value || [])
const releases = computed(() => entries.value.filter((e) => !isPage(e)))
const sections = computed(() => sectionsOf(entries.value))
const panels = computed(() => [
  'home',
  'new',
  'search',
  ...sections.value.map((section) => section.name),
])
const results = computed(() =>
  searchExplore(entries.value.filter(isPage), query.value.trim()),
)
const resultCount = computed(() =>
  results.value.length === 1
    ? __('1 result for “{0}”', [query.value.trim()])
    : __('{0} results for “{1}”', [results.value.length, query.value.trim()]),
)

watch(exploreOpen, (open) => open && reset(), { immediate: true })

function reset() {
  tab.value = 'home'
  query.value = ''
  highlighted.value = []
  detail.value = exploreEntryId.value
  load()
}

async function load() {
  loading.value = true
  try {
    await loadExploreCatalog()
  } catch (error) {
    console.error('Could not load Explore CRM', error)
  } finally {
    loading.value = false
  }
}

function sectionList(name) {
  const section = sections.value.find((s) => s.name === name)
  const count = section.entries.length
  return {
    title: name,
    description: count === 1 ? __('1 page') : __('{0} pages', [count]),
    entries: section.entries,
  }
}

function selectTab(value) {
  tab.value = value
  detail.value = null
  if (value !== 'search') query.value = ''
  if (value === 'new') markAllRead()
}

function markAllRead() {
  if (!unreadExploreReleases.value.length) return
  highlighted.value = [...unreadExploreReleases.value]
  for (const id of highlighted.value) {
    markExploreReleaseRead(id).catch((error) =>
      console.error('Could not mark CRM release as read', error),
    )
  }
}

function onSearch(value) {
  detail.value = null
  if (value.trim()) tab.value = 'search'
  else if (tab.value === 'search') tab.value = 'home'
}

function run(action) {
  exploreOpen.value = false
  action()
}
</script>

<style>
.explore-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 28px;
  margin: 32px 0 4px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-gray-8);
}
@media (prefers-reduced-motion: no-preference) {
  .explore-fade {
    animation: explore-fade 320ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
}
@keyframes explore-fade {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}
</style>
