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
      {{ __('Features, guides and release notes for Frappe CRM.') }}
    </template>
    <SettingsSidebar>
      <TextInput
        v-model="query"
        size="sm"
        type="search"
        :placeholder="__('Search')"
        :aria-label="__('Search features and guides')"
        class="-mb-1"
        @update:model-value="onSearch"
        @keydown.stop
      >
        <template #prefix>
          <span class="lucide-search size-3.5 text-ink-gray-5" />
        </template>
      </TextInput>
      <SettingsNavGroup>
        <SettingsNavItem value="home">
          <template #prefix><span class="lucide-house size-4" /></template>
          {{ __('Home') }}
        </SettingsNavItem>
        <SettingsNavItem value="new">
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
      <SettingsNavGroup :label="__('Learn')">
        <SettingsNavItem value="features">
          <template #prefix
            ><span class="lucide-layout-grid size-4"
          /></template>
          {{ __('Features') }}
        </SettingsNavItem>
        <SettingsNavItem value="guides">
          <template #prefix><span class="lucide-book-open size-4" /></template>
          {{ __('Guides') }}
        </SettingsNavItem>
      </SettingsNavGroup>
      <SettingsNavGroup :label="__('Help')">
        <a
          :href="DOCS_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="flex h-7 items-center gap-2 rounded-4 px-2 text-base text-ink-gray-7 hover:bg-surface-gray-2"
        >
          <span class="lucide-file-text size-4" aria-hidden="true" />
          <span class="flex-1">{{ __('Documentation') }}</span>
          <span
            class="lucide-arrow-up-right size-3.5 text-ink-gray-4"
            aria-hidden="true"
          />
        </a>
      </SettingsNavGroup>
    </SettingsSidebar>

    <SettingsContent>
      <SettingsPanel v-for="panel in panels" :key="panel" :value="panel">
        <div v-if="!entries" class="px-[4.4rem] pt-10" role="status">
          <p v-if="state === 'loading'" class="text-base text-ink-gray-5">
            {{ __('Loading…') }}
          </p>
          <template v-else>
            <p class="text-base text-ink-gray-7">
              {{ __('Couldn’t load Explore CRM.') }}
            </p>
            <Button class="mt-3" :label="__('Try again')" @click="load" />
          </template>
        </div>
        <ExploreArticle
          v-else-if="detail"
          :id="detail"
          :key="detail"
          :entries="entries"
          :back-label="labels[panel]"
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
          :entries="entries"
          :highlighted="highlighted"
          @open="detail = $event"
        />
        <ExploreList
          v-else
          :kind="panel"
          :entries="entries"
          :query="query.trim()"
          @open="detail = $event"
        />
      </SettingsPanel>
    </SettingsContent>
  </SettingsDialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import {
  Button,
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
  loadExploreCatalog,
  markExploreReleaseRead,
  unreadExploreReleases,
} from '@/data/explore'
import ExploreArticle from './ExploreArticle.vue'
import ExploreHome from './ExploreHome.vue'
import ExploreList from './ExploreList.vue'
import ExploreReleases from './ExploreReleases.vue'

const DOCS_URL = 'https://docs.frappe.io/crm'
const panels = ['home', 'new', 'features', 'guides', 'search']
const labels = {
  home: __('Home'),
  new: __('What’s new'),
  features: __('Features'),
  guides: __('Guides'),
  search: __('Search'),
}

const tab = ref('home')
const detail = ref(null)
const query = ref('')
const state = ref('loading')
const highlighted = ref([])
const entries = computed(() => exploreEntries.value)

watch(exploreOpen, (open) => open && reset(), { immediate: true })

function reset() {
  tab.value = 'home'
  query.value = ''
  highlighted.value = []
  detail.value = exploreEntryId.value
  load()
}

async function load() {
  state.value = 'loading'
  try {
    await loadExploreCatalog()
  } catch (error) {
    console.error('Could not load Explore CRM', error)
    state.value = 'unavailable'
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
