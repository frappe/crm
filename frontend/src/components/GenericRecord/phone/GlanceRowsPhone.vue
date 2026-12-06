<!-- A phone record's glance rows under its card: one per panel section with `phone: 'glance'`, drawn by its `glance` component (else its title and a chevron). A tap opens the full section in a sheet. -->
<template>
  <div
    v-if="sections.length"
    class="flex flex-col border-t border-outline-gray-1"
  >
    <div
      v-for="(section, index) in sections"
      :key="section.name"
      role="button"
      tabindex="0"
      class="flex min-h-12 items-center gap-2.5 pl-4 pr-3 active:bg-surface-gray-2"
      :class="{ 'border-t border-outline-gray-1': index }"
      @click="openSection(section)"
      @keydown.enter.self="openSection(section)"
    >
      <component
        :is="section.glance"
        v-if="section.glance"
        v-bind="getScriptProps(section, 'section')"
      />
      <template v-else>
        <span class="min-w-0 flex-1 truncate text-base text-ink-gray-8">
          {{ __(getTitle(section)) }}
        </span>
        <span
          class="lucide-chevron-right size-4 shrink-0 text-ink-gray-5"
          aria-hidden="true"
        />
      </template>
    </div>
  </div>
  <BottomSheet v-model:open="isOpen" :title="shown ? __(getTitle(shown)) : ''">
    <div v-if="shown" class="px-4 pb-6">
      <component
        :is="shown.component"
        v-bind="getScriptProps(shown, 'section')"
      />
    </div>
  </BottomSheet>
</template>

<script setup>
import { providePhonePickers, useBackClose } from '@/composables/phone'
import { BottomSheet } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  /** The panel sections shown as glance rows (splitPhoneSections). */
  sections: { type: Array, default: () => [] },
  /** The props a script's panel section component gets. */
  getScriptProps: { type: Function, required: true },
})

providePhonePickers()

const isOpen = ref(false)
const shownName = ref(null)
// by name, so the sheet shows the section as the record changes
const shown = computed(() =>
  props.sections.find((section) => section.name === shownName.value),
)

useBackClose(
  () => isOpen.value,
  () => (isOpen.value = false),
)

function openSection(section) {
  shownName.value = section.name
  isOpen.value = true
}

function getTitle(section) {
  return section.title || section.label || section.name
}
</script>
