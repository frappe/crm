<!-- A desktop record's tab bar, inside its Tabs: the tabs scroll under the open tab's action (the default slot), pinned at the bar's end. A fade marks tabs out of view, a chevron scrolls to them, and the open tab scrolls into view. -->
<template>
  <div class="flex shrink-0 items-center gap-1 border-b pr-5">
    <div class="relative min-w-0 flex-1">
      <TabList
        ref="list"
        class="min-h-[45px] scroll-px-10 gap-7.5 overflow-x-auto !border-b-0 px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:h-0 [&_[data-slot=tab-indicator]]:translate-y-0"
        @scroll.passive="measure"
      >
        <TabTrigger
          v-for="tab in tabs"
          :key="tab.value"
          :value="tab.value"
          :iconLeft="tab.iconLeft"
        >
          {{ __(tab.label) }}
          <template v-if="tab.count" #suffix="{ active }">
            <span
              class="tabular-nums"
              :class="active ? 'text-ink-gray-7' : 'text-ink-gray-5'"
            >
              {{ tab.count }}
            </span>
          </template>
        </TabTrigger>
      </TabList>
      <div
        v-if="hidden.start"
        class="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-l from-transparent to-surface-base"
        aria-hidden="true"
      />
      <div
        v-if="hidden.end"
        class="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-r from-transparent to-surface-base"
        aria-hidden="true"
      />
    </div>
    <Button
      v-if="hidden.start || hidden.end"
      variant="ghost"
      :icon="hidden.end ? 'lucide-chevron-right' : 'lucide-chevron-left'"
      :label="hidden.end ? __('More tabs') : __('Earlier tabs')"
      @click="scrollTabs"
    />
    <slot />
  </div>
</template>

<script setup>
import { useResizeObserver } from '@vueuse/core'
import { TabList, TabTrigger } from 'frappe-ui'
import { computed, nextTick, reactive, useTemplateRef, watch } from 'vue'

const props = defineProps({
  /** The page's tabs: `{ value, label, iconLeft, count }`. */
  tabs: { type: Array, required: true },
  /** The open tab's value: it scrolls into view when it opens. */
  activeTab: { type: String, default: '' },
})

const list = useTemplateRef('list')
const listElement = computed(() => list.value?.$el)
// which ends of the tab list are scrolled out of view
const hidden = reactive({ start: false, end: false })

function measure() {
  const element = listElement.value
  if (!element) return
  const { scrollLeft, clientWidth, scrollWidth } = element
  hidden.start = scrollLeft > 1
  hidden.end = scrollLeft + clientWidth < scrollWidth - 1
}

// the tabs out of view on the right, else back to the first
function scrollTabs() {
  const element = listElement.value
  const left = hidden.end ? element.scrollLeft + element.clientWidth * 0.8 : 0
  element.scrollTo({ left, behavior: 'smooth' })
}

useResizeObserver(listElement, measure)
watch(
  () => listElement.value && props.activeTab,
  () =>
    listElement.value
      ?.querySelector('[data-state=active]')
      ?.scrollIntoView({ inline: 'nearest', block: 'nearest' }),
  { flush: 'post', immediate: true },
)
watch(
  () => props.tabs.map((tab) => [tab.label, tab.count]).join(),
  () => nextTick(measure),
  { immediate: true },
)
</script>
