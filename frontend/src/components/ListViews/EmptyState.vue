<template>
  <!-- `inline` sits in the page flow (a tab, a card); otherwise it floats over a full-height page -->
  <div
    :class="
      inline
        ? [
            'flex w-full flex-1 flex-col items-center px-4',
            { 'justify-center': centered },
          ]
        : 'relative flex h-full w-full justify-center'
    "
  >
    <!-- a third of the way down the space the parent gives, at least 3rem -->
    <div v-if="inline && !centered" class="min-h-12 grow" />
    <div
      class="flex w-full flex-col items-center gap-3 px-4"
      :class="[
        widthClass,
        inline ? 'shrink-0' : 'absolute left-1/2 -translate-x-1/2',
      ]"
      :style="inline ? null : { top }"
    >
      <Icon :icon="icon" class="size-7.5 text-ink-gray-5" />
      <div class="flex flex-col items-center gap-1 text-balance text-center">
        <span v-if="computedTitle" class="text-lg-medium text-ink-gray-8">
          {{ computedTitle }}
        </span>
        <span v-if="computedDescription" class="text-p-base text-ink-gray-6">
          {{ computedDescription }}
        </span>
      </div>
      <div
        v-if="onCreate || importDoctype || docsLink || $slots.actions"
        class="mt-2 flex flex-wrap items-center justify-center gap-2"
      >
        <slot name="actions" />
        <!-- the page header holds the one solid Create -->
        <Button
          v-if="onCreate"
          :label="__('Create')"
          iconLeft="lucide-plus"
          @click="onCreate"
        />
        <Button
          v-if="importDoctype"
          :label="__('Import')"
          iconLeft="lucide-upload"
          @click="openDataImport(importDoctype)"
        />
        <Button
          v-if="docsLink"
          variant="outline"
          :label="__('Documentation')"
          iconLeft="lucide-external-link"
          :href="docsLink"
        />
      </div>
    </div>
    <div v-if="inline && !centered" class="min-h-12 grow-[2]" />
  </div>
</template>
<script setup>
import Icon from '@/components/Icon.vue'
import { openDataImport } from '@/composables/dataImportDialog'
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, default: '' },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  icon: {
    type: [String, Object],
    default: 'file-text',
  },
  top: { type: String, default: '35%' },
  inline: { type: Boolean, default: false },
  // with `inline`: in the middle of the space instead of a third of the way down
  centered: { type: Boolean, default: false },
  width: { type: String, default: 'md' },
  // true when the list is empty only because of the applied filters
  filtered: { type: Boolean, default: false },
  docsLink: { type: String, default: '' },
  importDoctype: { type: String, default: '' },
  // declared as a prop so the Create button only shows when a page listens to @create
  onCreate: { type: Function, default: null },
})

const computedTitle = computed(() => {
  if (props.filtered) return __('No {0} Found', [__(props.name)])
  if (props.title || !props.name) return props.title
  return __('No {0} Found', [__(props.name)])
})

const computedDescription = computed(() => {
  if (props.filtered) return __('Clear the filters to see all records.')
  return props.description
})

// a cap, not a share of the screen, so a phone gets its full width
const widthClass = computed(() => {
  switch (props.width) {
    case 'sm':
      return 'max-w-80'
    case 'lg':
      return 'max-w-3xl'
    default:
      return 'max-w-md'
  }
})
</script>
