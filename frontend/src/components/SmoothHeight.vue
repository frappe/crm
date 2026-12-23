<!-- Content that opens and closes by its height. Where the content still grows as it opens (an email's iframe has its height only once it loads), the height goes on to the new one from where it is; reka-ui's Collapsible measures once, and would jump at the end. At rest the height is the content's own. What toggles inside while this moves switches at once, as this height already follows it. -->
<template>
  <div
    ref="frame"
    class="smooth-height"
    :class="{ 'is-moving': isMoving }"
    :inert="!open || undefined"
  >
    <div ref="content" class="flow-root">
      <slot v-if="hasContent" />
    </div>
  </div>
</template>

<script setup>
import { HEIGHTS_AT_ONCE } from '@/composables/smoothHeight'
import {
  computed,
  inject,
  onBeforeUnmount,
  onDeactivated,
  provide,
  ref,
  useTemplateRef,
  watch,
} from 'vue'

const props = defineProps({
  open: { type: Boolean, default: true },
  /** A state that changes the open content's height: when it changes, the height moves to the new one. */
  follow: { type: [Boolean, String, Number], default: null },
  /** Closed content stays in the DOM, so an iframe keeps its page and height, until a KeepAlive takes it out (iframes load again then). */
  keep: { type: Boolean, default: false },
})

// longer than the transition, and than an email's iframe takes to load and grow
const QUIET_MS = 500

const frame = useTemplateRef('frame')
const content = useTemplateRef('content')
const hasContent = ref(props.open)
const isMoving = ref(false)
const isAtOnce = inject(HEIGHTS_AT_ONCE, ref(false))
provide(
  HEIGHTS_AT_ONCE,
  computed(() => isMoving.value || isAtOnce.value),
)

// runs before the DOM changes: the height starts from what shows now
watch([() => props.open, () => props.follow], (_, [wasOpen]) => {
  if (props.open) hasContent.value = true
  if (isAtOnce.value) return rest()
  const start =
    wasOpen || isMoving.value ? frame.value.getBoundingClientRect().height : 0
  frame.value.style.height = `${start}px`
  isMoving.value = true
  followContent()
})

// the observer calls once on its own, after layout and before paint, then as the content grows
let observer
function followContent() {
  observer?.disconnect()
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => {
      const height = props.open
        ? content.value.getBoundingClientRect().height
        : 0
      frame.value.style.height = `${height}px`
      restWhenQuiet()
    })
    observer.observe(content.value)
  }
  restWhenQuiet()
}

let quiet
function restWhenQuiet() {
  clearTimeout(quiet)
  quiet = setTimeout(rest, QUIET_MS)
}

function rest() {
  stop()
  frame.value.style.height = ''
  isMoving.value = false
  if (!props.open && !props.keep) hasContent.value = false
}

onDeactivated(() => {
  if (!frame.value) return // unmounted in the KeepAlive
  rest()
  hasContent.value = props.open
})

function stop() {
  clearTimeout(quiet)
  observer?.disconnect()
}
onBeforeUnmount(stop)
</script>

<style scoped>
.smooth-height {
  transition: height 180ms ease-out;
}
.smooth-height > div {
  transition: opacity 180ms ease-out;
}
/* only the height is cut: a row's hover surface may reach past the sides */
.smooth-height.is-moving,
.smooth-height[inert] {
  overflow-y: clip;
}
.smooth-height[inert] {
  height: 0;
}
.smooth-height[inert] > div {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .smooth-height,
  .smooth-height > div {
    transition: none;
  }
}
</style>
