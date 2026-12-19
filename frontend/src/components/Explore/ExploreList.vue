<template>
  <SettingsHeader :title="header.title" :description="header.description" />
  <SettingsBody>
    <div class="explore-fade">
      <section v-for="section in groups" :key="section.key" class="mt-6">
        <h3 v-if="section.label" class="text-sm-medium text-ink-gray-8">
          {{ section.label }}
        </h3>
        <ExploreRow
          v-for="(entry, index) in section.entries"
          :key="entry.id"
          :title="entry.title"
          :description="entry.summary"
          @open="$emit('open', entry.id)"
        >
          <template #prefix>
            <span
              v-if="kind === 'guides'"
              class="grid size-[18px] place-items-center rounded-full border border-outline-gray-3 text-xs font-medium text-ink-gray-6"
            >
              {{ index + 1 }}
            </span>
            <span v-else :class="entryIcon(entry)" class="size-4" />
          </template>
          <template v-if="kind === 'search'" #suffix>
            {{ entryLabel(entry) }}
          </template>
        </ExploreRow>
      </section>
      <div
        v-if="!groups.length"
        class="flex flex-col items-center gap-1.5 py-12 text-sm text-ink-gray-5"
        role="status"
      >
        <span class="lucide-search-x size-5 text-ink-gray-4" />
        <span class="text-ink-gray-7">{{ emptyText }}</span>
        <span v-if="kind === 'search'">
          {{ __('Try a feature or a task, like “follow up” or “email”.') }}
        </span>
      </div>
    </div>
  </SettingsBody>
</template>

<script setup>
import { computed } from 'vue'
import { SettingsBody, SettingsHeader } from 'frappe-ui'
import { searchExplore } from '@/utils/exploreSearch'
import ExploreRow from './ExploreRow.vue'
import { entryIcon, entryLabel, topicKeys, topicLabel } from './topics'

const props = defineProps({
  entries: { type: Array, required: true },
  kind: {
    type: String,
    required: true,
    validator: (value) => ['features', 'guides', 'search'].includes(value),
  },
  query: { type: String, default: '' },
})
defineEmits(['open'])

const results = computed(() =>
  searchExplore(
    props.entries.filter((e) => e.kind !== 'release'),
    props.query,
  ),
)

const header = computed(() => {
  if (props.kind === 'features')
    return {
      title: __('Features'),
      description: __('Everything Frappe CRM can do, grouped by area.'),
    }
  if (props.kind === 'guides')
    return {
      title: __('Guides'),
      description: __('Short walkthroughs for everyday sales work.'),
    }
  const count = results.value.length
  return {
    title: __('Search'),
    description:
      count === 1
        ? __('1 result for “{0}”', [props.query])
        : __('{0} results for “{1}”', [count, props.query]),
  }
})

const groups = computed(() => {
  if (props.kind === 'search') return group('search', '', results.value)
  if (props.kind === 'guides') return group('guides', '', ofKind('guide'))
  const features = ofKind('feature')
  return topicKeys.flatMap((topic) =>
    group(
      topic,
      topicLabel(topic),
      features.filter((e) => e.topic === topic),
    ),
  )
})

const emptyText = computed(() =>
  props.kind === 'search'
    ? __('Nothing matches “{0}”', [props.query])
    : __('Nothing here yet.'),
)

function ofKind(kind) {
  return props.entries.filter((e) => e.kind === kind)
}

function group(key, label, entries) {
  return entries.length ? [{ key, label, entries }] : []
}
</script>
