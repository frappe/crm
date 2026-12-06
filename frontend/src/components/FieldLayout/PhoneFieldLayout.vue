<!-- A phone's fields: CRM's own controls with bottom-sheet pickers, until the phone layouts move to the field kit. -->
<template>
  <div
    class="flex flex-col"
    :class="{
      'border border-outline-gray-1 rounded-6': isCard,
      'border-outline-elevation-2': isCard,
    }"
  >
    <Tabs
      v-model="selectedTab"
      as="div"
      :tabs="processedTabs"
      :class="[
        !hasTabs ? `[&_[role='tablist']]:hidden` : '',
        flat ? FLAT_TAB_ROW : '',
        `[&_[role='tablist']::-webkit-scrollbar]:h-0 [&_[role='tab']]:shrink-0 [&_[role='tabpanel']]:overflow-visible !overflow-visible`,
      ]"
    >
      <template #tab-label="{ tab }">
        {{ tab.label ? __(tab.label) : '' }}
      </template>
      <template #tab-panel="{ tab }">
        <div
          class="sections"
          :class="{
            'my-4 sm:my-5': isCard,
            'mx-auto w-full max-w-3xl px-5 py-6': flat,
          }"
        >
          <template v-for="section in tab.sections" :key="section.name">
            <Section :section="section" :data-name="section.name" />
          </template>
        </div>
      </template>
    </Tabs>
  </div>
</template>

<script setup>
import Section from '@/components/FieldLayout/Section.vue'
import { useDocument } from '@/data/document'
import { Tabs } from 'frappe-ui'
import { computed, provide, watch } from 'vue'

const props = defineProps({
  tabs: { type: Array, default: () => [] },
  data: { type: Object, default: () => ({}) },
  doctype: { type: String, default: 'CRM Lead' },
  docname: { type: String, default: '' },
  isGridRow: { type: Boolean, default: false },
  preview: { type: Boolean, default: false },
  context: { type: Object, default: null },
  /** No card: the doctype's tabs are a full-width row, sections are split by lines only. */
  flat: { type: Boolean, default: false },
})

// a second row under the record page's own tabs, pinned while the form scrolls
const FLAT_TAB_ROW =
  "[&_[role='tablist']]:sticky [&_[role='tablist']]:top-0 [&_[role='tablist']]:z-10 [&_[role='tablist']]:bg-surface-base [&_[role='tablist']]:min-h-[45px] [&_[role='tablist']]:gap-7.5 [&_[role='tablist']]:px-5 [&_[role='tablist']]:border-b"

const tabIndex = defineModel('tabIndex', { type: Number, default: 0 })
const tabName = defineModel('tabName', { type: String, default: '' })

// The authoritative document name. Prefer the explicit docname prop (known
// synchronously by the parent modal) over data.name, which is empty while the
// document is still loading and would bind field changes to the wrong cache.
const resolvedDocname = computed(() => props.docname || props.data?.name || '')

// Get fieldPropertyOverrides for tab/section overrides
let overrides = {}
if (props.context) {
  // Standalone mode: use externally managed context, skip useDocument
  overrides = computed(() => props.context?.fieldPropertyOverrides || {})
} else if (!props.isGridRow) {
  const { document: doc } = useDocument(props.doctype, resolvedDocname.value)
  overrides = computed(() => doc?.fieldPropertyOverrides || {})
} else {
  overrides = computed(() => ({}))
}

const processedTabs = computed(() => {
  const ov = overrides.value
  return props.tabs
    .map((tab) => {
      const tabOverrides = ov[tab.name]
      const processedTab = tabOverrides ? { ...tab, ...tabOverrides } : tab
      return {
        ...processedTab,
        sections: processedTab.sections.map((section) => {
          const sectionOverrides = ov[section.name]
          return sectionOverrides
            ? { ...section, ...sectionOverrides }
            : section
        }),
      }
    })
    .filter((tab) => !tab.hidden)
    .map((tab, i) => ({ ...tab, value: tab.name || String(i) }))
})

const hasTabs = computed(() => {
  return (
    processedTabs.value.length > 1 ||
    (processedTabs.value.length == 1 && processedTabs.value[0].label)
  )
})

const isCard = computed(() => hasTabs.value && !props.flat)

const selectedTab = computed({
  get() {
    const tabs = processedTabs.value
    const namedTab =
      tabName.value && tabs.find((tab) => tab.name === tabName.value)
    return (namedTab || tabs[tabIndex.value])?.value
  },
  set(value) {
    const index = processedTabs.value.findIndex((tab) => tab.value === value)
    tabIndex.value = index
    tabName.value = processedTabs.value[index]?.name || ''
  },
})

watch(
  processedTabs,
  (tabs) => {
    if (!tabs.length) {
      tabIndex.value = 0
      tabName.value = ''
      return
    }
    if (tabName.value && tabs.some((tab) => tab.name === tabName.value)) {
      tabIndex.value = tabs.findIndex((tab) => tab.name === tabName.value)
      return
    }
    if (tabIndex.value >= tabs.length) {
      tabIndex.value = tabs.length - 1
    }
    tabName.value = tabs[tabIndex.value]?.name || ''
  },
  { immediate: true },
)

provide(
  'data',
  computed(() => props.data),
)
provide('hasTabs', isCard)
provide('doctype', props.doctype)
provide('docname', resolvedDocname)
provide('preview', props.preview)
provide('isGridRow', props.isGridRow)
provide('fieldLayoutContext', props.context)
</script>
<style scoped>
.section:not(:has(.field)) {
  display: none;
}

.section:has(.field):nth-child(1 of .section:has(.field)) {
  border-top: none;
  margin-top: 0;
  padding-top: 0;
}
</style>
