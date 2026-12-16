<!-- A phone record's tabs: a scrolling row with icon, label and count, the open tab's + at its end, and content that a sideways swipe moves through. -->
<template>
  <div class="flex flex-1 flex-col">
    <div
      class="sticky top-0 z-10 flex items-center border-y border-outline-gray-1 bg-surface-base"
    >
      <div
        ref="tabRow"
        class="flex min-w-0 flex-1 gap-5 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,black_85%,transparent)] [scrollbar-width:none]"
        role="tablist"
      >
        <button
          v-for="tab in shownTabs"
          :key="tab.value"
          type="button"
          role="tab"
          :aria-selected="tab.value === current.value"
          class="-mb-px flex h-11 shrink-0 items-center gap-1.5 border-b-2 text-base"
          :class="
            tab.value === current.value
              ? 'border-outline-gray-9 font-medium text-ink-gray-9'
              : 'border-transparent text-ink-gray-5'
          "
          @click="activeTab = tab.value"
        >
          <span
            v-if="typeof tab.iconLeft === 'string'"
            :class="tab.iconLeft"
            class="size-4 shrink-0"
            aria-hidden="true"
          />
          <component
            :is="tab.iconLeft"
            v-else-if="tab.iconLeft"
            class="size-4 shrink-0"
          />
          {{ __(tab.label) }}
          <span
            v-if="tab.count"
            class="tabular-nums"
            :class="
              tab.value === current.value
                ? 'text-ink-gray-7'
                : 'text-ink-gray-5'
            "
          >
            {{ tab.count }}
          </span>
        </button>
        <span class="w-8 shrink-0" aria-hidden="true" />
      </div>
      <div class="flex shrink-0 items-center pe-2 empty:hidden">
        <RecordTabAction
          :tab="current"
          :name="name"
          :linkedList="
            current.linkedList
              ? getScriptProps(current, 'tab').linkedList
              : null
          "
          @run="(action) => emit('run', action)"
          @linked="emit('created')"
        />
      </div>
    </div>
    <div
      class="flex flex-1 flex-col overflow-x-clip [touch-action:pan-y]"
      role="tabpanel"
      @touchstart.passive="onSwipeStart"
      @touchend="onSwipeEnd"
      @touchcancel="swipeFrom = null"
    >
      <!-- the content slides the way the tabs moved -->
      <Transition
        mode="out-in"
        enter-active-class="transition duration-150 ease-out"
        leave-active-class="transition duration-100 ease-in"
        :enter-from-class="`${slide.enter} opacity-0`"
        :leave-to-class="`${slide.leave} opacity-0`"
      >
        <div :key="current.value" class="flex flex-1 flex-col">
          <LinkedListPhone
            v-if="current.linkedList"
            v-bind="getScriptProps(current, 'tab')"
          />
          <!-- a side panel section's component expects the panel's padding -->
          <div
            v-else-if="current.component"
            class="flex flex-1 flex-col"
            :class="{ 'px-4 py-3': current.panelSection }"
          >
            <component
              :is="current.component"
              v-bind="getScriptProps(current, 'tab')"
            />
          </div>
          <AttachmentsTab
            v-else-if="current.value === 'attachments'"
            :key="attachmentsVersion"
            :doctype="doctype"
            :docname="name"
            :action="current.action"
            @runAction="(action) => emit('run', action)"
          />
          <ConnectionsPhone
            v-else-if="current.value === 'connections'"
            :groups="connections"
            :doctype="doctype"
            :name="name"
            @created="emit('created')"
          />
          <RecordTimeline
            v-else
            :doctype="doctype"
            :name="name"
            :timelineRows="timelineRows"
            :activities="getTabActivities(current)"
            :pinnedLast="current.pinnedLast"
            :allActivities="timeline.data"
            :loading="timeline.loading"
            :paginate="PAGED_TABS.includes(current.value) ? paginate : null"
            :tab="current.value"
            :label="current.label"
            :icon="current.iconLeft"
            :action="current.action"
            @runAction="(action) => emit('run', action)"
          />
        </div>
      </Transition>
    </div>
  </div>
</template>

<script setup>
import AttachmentsTab from '@/components/GenericRecord/AttachmentsTab.vue'
import ConnectionsPhone from '@/components/GenericRecord/phone/ConnectionsPhone.vue'
import LinkedListPhone from '@/components/GenericRecord/phone/LinkedListPhone.vue'
import RecordTabAction from '@/components/GenericRecord/RecordTabAction.vue'
import RecordTimeline from '@/components/GenericRecord/RecordTimeline.vue'
import { PAGED_TABS } from '@/data/recordActivities'
import { getSwipeStep } from '@/utils/recordPagePhone'
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  tabs: { type: Array, required: true },
  timeline: { type: Object, required: true },
  paginate: { type: Object, default: null },
  getTabActivities: { type: Function, required: true },
  /** A doctype script's `timelineRows`, as the desktop feed takes them. */
  timelineRows: { type: Object, default: null },
  connections: { type: Array, default: () => [] },
  attachmentsVersion: { type: Number, default: 0 },
  /** The props a script tab's component gets, as on the desktop. */
  getScriptProps: { type: Function, required: true },
})

const emit = defineEmits(['created', 'run'])

// tabs stay out of history: Back leaves the record, it does not step through tabs
const activeTab = defineModel('activeTab', {
  type: String,
  default: 'activity',
})

// Details opens from the quick actions as a sheet on a phone
const shownTabs = computed(() =>
  props.tabs.filter((tab) => tab.value !== 'details'),
)
const current = computed(
  () =>
    shownTabs.value.find((tab) => tab.value === activeTab.value) ||
    shownTabs.value[0],
)

const tabRow = ref(null)
watch(activeTab, () =>
  nextTick(() =>
    tabRow.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({
      inline: 'center',
      block: 'nearest',
      behavior: 'smooth',
    }),
  ),
)

const SLIDES = {
  next: { enter: 'translate-x-8', leave: '-translate-x-8' },
  previous: { enter: '-translate-x-8', leave: 'translate-x-8' },
}
const slide = ref(SLIDES.next)
watch(activeTab, (value, oldValue) => {
  const order = shownTabs.value.map((tab) => tab.value)
  const isNext = order.indexOf(value) > order.indexOf(oldValue)
  slide.value = isNext ? SLIDES.next : SLIDES.previous
})

const swipeFrom = ref(null)

function onSwipeStart(event) {
  const { clientX, clientY } = event.touches[0]
  swipeFrom.value = isSwipeable(event.target, clientX)
    ? { x: clientX, y: clientY }
    : null
}

function onSwipeEnd(event) {
  const from = swipeFrom.value
  swipeFrom.value = null
  if (!from) return
  const { clientX, clientY } = event.changedTouches[0]
  const step = getSwipeStep(clientX - from.x, clientY - from.y)
  const index = shownTabs.value.indexOf(current.value)
  const next = shownTabs.value[index + step]
  if (step && next) activeTab.value = next.value
}

// The 24px at each screen edge belong to the phone's own Back gesture, and a
// swipe that starts in anything that scrolls sideways is left to it.
function isSwipeable(target, x) {
  if (x < 24 || window.innerWidth - x < 24) return false
  for (
    let node = target;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const { overflowX } = getComputedStyle(node)
    const scrolls = ['auto', 'scroll'].includes(overflowX)
    if (scrolls && node.scrollWidth > node.clientWidth + 1) return false
  }
  return true
}
</script>
