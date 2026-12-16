<template>
  <SettingsHeader>
    <Button
      variant="ghost"
      size="sm"
      icon-left="lucide-arrow-left"
      :label="backLabel"
      class="-ml-2 mb-3"
      @click="$emit('back')"
    />
    <template v-if="entry">
      <div class="mb-1.5 flex items-center gap-2 text-sm text-ink-gray-5">
        <span :class="entryIcon(entry)" class="size-3.5" aria-hidden="true" />
        {{ entryLabel(entry) }}
      </div>
      <h2
        ref="heading"
        tabindex="-1"
        class="text-xl font-semibold tracking-tight text-ink-gray-9 focus-visible:outline-none"
      >
        {{ entry.title }}
      </h2>
      <p class="mt-1 text-p-base text-ink-gray-6">{{ entry.summary }}</p>
    </template>
  </SettingsHeader>
  <SettingsBody>
    <p
      v-if="state === 'loading'"
      class="mt-6 text-base text-ink-gray-5"
      role="status"
    >
      {{ __('Loading…') }}
    </p>
    <div v-else-if="state !== 'ready'" class="mt-6" role="status">
      <p class="text-base text-ink-gray-7">{{ problem }}</p>
      <Button
        v-if="state === 'unavailable'"
        class="mt-3"
        :label="__('Try again')"
        @click="load"
      />
    </div>
    <div v-else class="explore-fade">
      <img
        v-if="entry.media"
        :src="entry.media"
        :alt="entry.media_alt"
        loading="lazy"
        referrerpolicy="no-referrer"
        class="mt-6 w-full rounded-5 border border-outline-gray-2"
      />
      <!-- The Markdown renderer's output passes through DOMPurify. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="explore-copy mt-6" v-html="html" />
      <div
        v-if="action || entry.docs"
        class="mt-7 flex items-center justify-end gap-2 border-t border-outline-gray-1 pt-4"
      >
        <Button
          v-if="entry.docs"
          variant="ghost"
          :label="__('Docs')"
          icon-right="lucide-arrow-up-right"
          :href="entry.docs"
        />
        <Button
          v-if="action"
          variant="solid"
          :label="action.label"
          @click="$emit('run', action.run)"
        />
      </div>
      <template v-if="related.length">
        <h3 class="explore-section-head">{{ __('Related') }}</h3>
        <ExploreRow
          v-for="item in related"
          :key="item.id"
          :title="item.title"
          :description="item.summary"
          @open="$emit('open', item.id)"
        >
          <template #prefix
            ><span :class="entryIcon(item)" class="size-4"
          /></template>
        </ExploreRow>
      </template>
    </div>
  </SettingsBody>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { marked } from 'marked'
import { Button, SettingsBody, SettingsHeader } from 'frappe-ui'
import { useRouter } from 'vue-router'
import { loadExploreEntry, markExploreReleaseRead } from '@/data/explore'
import { sanitizeHTML } from '@/utils'
import { openSettings } from '@/composables/settings'
import { isPhone } from '@/composables/phone'
import { hasPermission } from '@/data/permission'
import { usersStore } from '@/stores/users'
import ExploreRow from './ExploreRow.vue'
import { entryIcon, entryLabel } from './topics'

const props = defineProps({
  id: { type: String, required: true },
  entries: { type: Array, required: true },
  backLabel: { type: String, required: true },
})
defineEmits(['back', 'open', 'run'])

const router = useRouter()
const { isManager } = usersStore()
const state = ref('loading')
const article = ref(null)
const heading = ref(null)

const entry = computed(
  () => article.value?.entry || props.entries.find((e) => e.id === props.id),
)
const html = computed(() =>
  sanitizeHTML(marked.parse(article.value?.markdown || '', { async: false })),
)
const related = computed(() =>
  (entry.value?.related || [])
    .map((id) => props.entries.find((item) => item.id === id))
    .filter(Boolean),
)
const problem = computed(() =>
  state.value === 'missing'
    ? __('This article isn’t available for your version of CRM.')
    : __('Couldn’t load this article.'),
)

watch(heading, (el) => el?.focus({ preventScroll: true }), { flush: 'post' })
load()

async function load() {
  state.value = 'loading'
  try {
    article.value = await loadExploreEntry(props.id)
    state.value = article.value.state
    if (state.value === 'ready' && entry.value.kind === 'release') {
      markExploreReleaseRead(props.id).catch((error) =>
        console.error('Could not mark CRM release as read', error),
      )
    }
  } catch (error) {
    console.error('Could not load Explore CRM article', error)
    state.value = 'unavailable'
  }
}

const recordActions = {
  leads: ['Leads', 'CRM Lead', __('Open Leads')],
  deals: ['Deals', 'CRM Deal', __('Open Deals')],
  dashboard: ['Dashboard', 'CRM Dashboard', __('Open Dashboard')],
}

const settingsActions = {
  'workflow-automations': __('Open Workflow Automations'),
  'sla-policies': __('Open SLA Policies'),
  'assignment-rules': __('Open Assignment Rules'),
  erpnext: __('Open ERPNext settings'),
}

const action = computed(() => {
  const key = entry.value?.action
  const record = recordActions[key]
  if (record && hasPermission(record[1], 'read')) {
    return { label: record[2], run: () => router.push({ name: record[0] }) }
  }
  if (Object.hasOwn(settingsActions, key) && isManager() && !isPhone.value) {
    return { label: settingsActions[key], run: () => openSettings(key) }
  }
  return null
})
</script>

<style scoped>
.explore-copy {
  font-size: 14px;
  line-height: 1.7;
  color: var(--ink-gray-7);
}
.explore-copy :deep(h2) {
  margin: 24px 0 6px;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink-gray-9);
}
.explore-copy :deep(p),
.explore-copy :deep(li) {
  margin-bottom: 8px;
}
.explore-copy :deep(strong) {
  font-weight: 550;
  color: var(--ink-gray-9);
}
.explore-copy :deep(ol) {
  list-style: decimal;
  padding-inline-start: 20px;
}
.explore-copy :deep(ul) {
  list-style: disc;
  padding-inline-start: 20px;
}
.explore-copy :deep(a) {
  text-decoration: underline;
  text-underline-offset: 0.18em;
}
</style>
