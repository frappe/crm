<!-- A scroll area that reloads its page's data when pulled down from the top on a phone. -->
<template>
  <div
    ref="scroller"
    class="relative overflow-y-auto overscroll-y-contain"
    @touchstart.passive="onTouchStart"
    @scroll.passive="trackTop"
    @touchend="end"
    @touchcancel="end"
  >
    <div
      class="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center"
      :style="{ height: `${pull}px` }"
      aria-hidden="true"
    >
      <div
        v-if="pull > 8"
        class="flex items-center gap-2 self-center text-sm text-ink-gray-5"
      >
        <LoadingIndicator v-if="refreshing" class="size-4" />
        <span
          v-else
          class="lucide-arrow-down size-4 transition-transform"
          :class="{ 'rotate-180': isReady }"
        />
        <span>{{ hint }}</span>
      </div>
    </div>
    <div
      class="flex min-h-full flex-col"
      :class="{ 'transition-transform duration-200': !pulling }"
      :style="pull ? { transform: `translateY(${pull}px)` } : undefined"
    >
      <slot />
    </div>
    <span class="sr-only" aria-live="polite">
      {{ refreshing ? __('Refreshing') : '' }}
    </span>
  </div>
</template>

<script setup>
import { isPhone } from '@/composables/phone'
import { LoadingIndicator } from 'frappe-ui'
import { computed, onBeforeUnmount, onMounted, provide, ref } from 'vue'

const props = defineProps({
  /** Reloads the page's data; the indicator stays until its promise settles. */
  onRefresh: { type: Function, required: true },
})

const LINE = 64
const scroller = ref(null)
const pull = ref(0)
const pulling = ref(false)
const refreshing = ref(false)
let startX = 0
let startY = null
let isTrackingMoves = false

const isReady = computed(() => pull.value >= LINE)
const hint = computed(() => {
  if (refreshing.value) return __('Refreshing')
  return isReady.value ? __('Release to refresh') : __('Pull to refresh')
})

// a gesture that owns the finger (a lifted kanban card) stops the pull
function cancelPull() {
  startY = null
  pulling.value = false
  if (!refreshing.value) pull.value = 0
}
provide('cancelPull', cancelPull)

// A non-passive touchmove makes every scroll wait for the page's script, so
// the scroller has one only while it rests at the top, where a pull starts.
// It is there before the touch: Chrome decides at touchstart whether the
// moves can be cancelled.
function trackTop() {
  const isAtTop = isPhone.value && scroller.value?.scrollTop <= 0
  if (isAtTop === isTrackingMoves) return
  isTrackingMoves = isAtTop
  if (isAtTop) {
    scroller.value.addEventListener('touchmove', onTouchMove, {
      passive: false,
    })
  } else {
    scroller.value?.removeEventListener('touchmove', onTouchMove)
  }
}
onMounted(trackTop)
onBeforeUnmount(() =>
  scroller.value?.removeEventListener('touchmove', onTouchMove),
)

function onTouchStart(event) {
  if (!isPhone.value || refreshing.value || scroller.value?.scrollTop > 0)
    return
  startX = event.touches[0].clientX
  startY = event.touches[0].clientY
}

function onTouchMove(event) {
  if (startY === null) return
  const { clientX, clientY } = event.touches[0]
  const distance = clientY - startY
  // mostly sideways is a tab swipe, not a pull
  if (Math.abs(clientX - startX) > Math.abs(distance)) return cancelPull()
  pulling.value = true
  pull.value = distance > 0 ? Math.min(110, distance * 0.55) : 0
  if (distance > 0 && event.cancelable) event.preventDefault()
}

async function end() {
  if (startY === null) return
  startY = null
  pulling.value = false
  if (!isReady.value) return void (pull.value = 0)
  refreshing.value = true
  pull.value = 52
  try {
    await props.onRefresh()
  } finally {
    refreshing.value = false
    pull.value = 0
  }
}
</script>
