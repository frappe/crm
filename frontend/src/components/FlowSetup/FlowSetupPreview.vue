<template>
  <div
    ref="root"
    class="relative text-start"
    :class="welcome && '-mx-6 h-full'"
    @animationend="settled"
  >
    <div
      ref="box"
      class="absolute start-0 top-0"
      :class="[
        glide && 'z-40',
        arriveFrom && 'flow-setup-preview-arrived',
        welcome &&
          'transition-opacity duration-200 ease-out motion-reduce:transition-none',
        welcome && !forward && 'opacity-85',
      ]"
      :style="boxStyle"
    >
      <SetupPreviewFrame
        class="!py-10 !ps-10"
        :url="page.url"
        :tabs="[{ title: page.title, active: true }]"
        :user="{ name: me.name, image: me.image }"
        :app-width="appWidth"
        :expanded="expanded"
        @expanded="emit('expanded')"
      >
        <template #tab-icon>
          <img
            v-if="tabBrand.favicon"
            :src="tabBrand.favicon"
            class="size-full object-contain"
          />
          <Avatar
            v-else-if="tabBrand.mark"
            shape="square"
            size="xs"
            :label="tabBrand.name"
          />
          <CRMLogo v-else class="size-full" />
        </template>
        <div
          ref="app"
          class="absolute inset-0 transition-opacity duration-150"
          :class="fading && 'opacity-0'"
        >
          <div
            class="absolute start-0 top-0 origin-top-left"
            :style="sceneStyle"
          >
            <PreviewApp
              :brand="welcome ? welcomeBrand : brand"
              :rows
              :team
              :crew="welcome ? getStoryTeam(frame) : null"
              :glow="welcome ? frame.glow : {}"
              :collapsed="region.sidebar === 'rail' && !expanded"
              :planned-faint="shown === 'owners'"
              :page="expanded ? 'home' : 'leads'"
            />
            <!-- the welcome window's sample CRM fades into the user's own as the window arrives -->
            <PreviewApp
              v-if="sampleLayer"
              class="absolute inset-0 transition-opacity duration-300 motion-reduce:transition-none"
              :class="glide?.moving && 'opacity-0'"
              :brand="storyBrand"
              :rows="doneRows"
              :crew="getStoryTeam(STORY_DONE)"
            />
          </div>
          <div
            class="absolute inset-0 transition-opacity duration-300 motion-reduce:transition-none"
            :class="region.page === 'form' && !expanded ? '' : 'opacity-0'"
          >
            <div class="origin-top-left" :style="formStyle">
              <PreviewForm :form="preview.form" :brand :site="formSite" />
            </div>
          </div>
        </div>
      </SetupPreviewFrame>
    </div>

    <FlowSetupCursor
      v-if="welcome && cursor"
      :x="cursor.x"
      :y="cursor.y"
      :label="cursor.label"
      :pressed="cursor.pressed"
      :shown="Boolean(frame.beat)"
    />

    <!-- the left edge stays crisp; the window runs off the screen's right edge and fades there -->
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-y-0 end-0 z-40 w-20 bg-gradient-to-l from-surface-base transition-opacity duration-300"
      :class="expanded && 'opacity-0'"
    />
    <!-- the welcome window fades out at the bottom of the screen; it lifts as the window arrives -->
    <div
      v-if="welcome || glide"
      aria-hidden="true"
      class="pointer-events-none inset-x-0 bottom-0 z-40 bg-gradient-to-b from-transparent to-surface-base to-80% transition-opacity duration-500 motion-reduce:transition-none"
      :class="[
        welcome ? 'absolute h-2/5' : 'fixed',
        glide?.moving && 'opacity-0',
      ]"
      :style="welcome ? null : { top: `${arriveFrom.fadeTop}px` }"
    />
  </div>
</template>

<script setup>
import CRMLogo from '@/components/Icons/CRMLogo.vue'
import FlowSetupCursor from './FlowSetupCursor.vue'
import PreviewApp from './preview/PreviewApp.vue'
import PreviewForm from './preview/PreviewForm.vue'
import {
  REGIONS,
  getRegionKey,
  getSceneStyle,
  getZoom,
} from './preview/previewCamera'
import { getLeadRows, getTeam, getPerson } from './preview/previewRows'
import {
  STORY_DONE,
  getStoryBrand,
  getStoryCursor,
  getStoryRows,
  getStorySite,
  getStoryTeam,
} from './preview/welcomeStory'
import { usersStore } from '@/stores/users'
import { storeToRefs } from 'pinia'
import { SetupPreviewFrame } from '@framework/ui/components/SetupFlow'
import { Avatar } from 'frappe-ui'
import {
  useElementSize,
  usePreferredReducedMotion,
  useResizeObserver,
  useWindowSize,
} from '@vueuse/core'
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'

/*
 * The live preview: one CRM window that never remounts, moved by a camera to
 * the part the open piece edits. It reads only `setupPreview`. On the welcome
 * screen (`welcome`) it shows a sample CRM; "Set up with Flow" mounts the pane's
 * copy at the welcome window's place (`arriveFrom`), and it glides into the pane.
 */
const props = defineProps({
  welcome: { type: Boolean, default: false },
  /** Where the welcome window was, from its `place` event: the pane's window starts there. */
  arriveFrom: { type: Object, default: null },
  /** True grows the window to the whole screen at 1:1, for "Open your CRM". */
  expanded: { type: Boolean, default: false },
  /** The welcome story's frame (welcomeStory.js): how far the sample CRM has filled in. */
  story: { type: Object, default: null },
  /** "Set up with Flow" is hovered or pressed: the welcome window comes forward. */
  forward: { type: Boolean, default: false },
  /** The website the welcome story reads: the one guessed from the user's email. */
  site: { type: String, default: '' },
})
const emit = defineEmits(['place', 'expanded'])

const preview = inject('setupPreview')
const brand = computed(() => preview.brand)
const users = usersStore()
const { getUser, getUserLabel } = users
const { allUsers } = storeToRefs(users)
const me = computed(() => {
  const user = getUser() || {}
  return { email: user.email, name: user.full_name, image: user.user_image }
})

// the frame's padding (!ps-10, !py-10), the right fade and the page header above the pane
const INSET = 40
const FADE = 80
const HEADER = 48

/*
 * Both copies draw the same box, so the hand-over is a move and nothing more:
 * as wide as from the welcome window's left edge to the screen's right edge,
 * and as tall as the pane. The pane's copy runs off the screen on the right.
 */
const { width: viewWidth, height: viewHeight } = useWindowSize()
const windowLeft = computed(() =>
  Math.max(24, Math.round((viewWidth.value - 1152) / 2)),
)
const boxWidth = computed(() => viewWidth.value - windowLeft.value + INSET)
const boxLeft = computed(() => (props.welcome ? windowLeft.value - INSET : 0))
// SetupPreviewFrame draws the app at width × 0.92 / 0.75 / appWidth: this keeps it at 1:1
const appWidth = computed(() =>
  Math.round(((boxWidth.value - INSET) * 0.92) / 0.75),
)

const motion = usePreferredReducedMotion()
const reducedMotion = computed(() => motion.value === 'reduce')

const root = ref(null)
const box = ref(null)
const app = ref(null)
const { width: rootWidth } = useElementSize(root)

/* The app area in app pixels, and how large the frame draws one of them on screen. */
const metrics = reactive({ scale: 1, height: 0 })
const ready = ref(false)
useResizeObserver(app, measure)
// the frame opens from 0.98: measure again once it stands still
function measure() {
  const element = app.value
  if (!element?.offsetWidth) return
  metrics.scale =
    element.getBoundingClientRect().width / element.offsetWidth || 1
  metrics.height = element.offsetHeight
  // motion starts once the first frame is in place: no slide-in on load
  if (!ready.value) afterPaint(() => (ready.value = true))
}
const clear = computed(
  () => (rootWidth.value - boxLeft.value - INSET - FADE) / metrics.scale,
)

/* The region the open piece frames; `shown` is the one on screen. Reduced motion crossfades. */
const target = computed(() =>
  props.welcome ? 'overview' : getRegionKey(preview.region),
)
const shown = ref(props.arriveFrom ? 'overview' : target.value)
const fading = ref(false)
let fadeTimer
watch(target, (key) => {
  if (glide.value && !glide.value.moving) return
  clearTimeout(fadeTimer)
  if (!reducedMotion.value || !ready.value) return (shown.value = key)
  fading.value = true
  fadeTimer = setTimeout(() => {
    shown.value = key
    fading.value = false
  }, 150)
})
const region = computed(() => REGIONS[shown.value])

const zoom = computed(() =>
  props.expanded
    ? 1
    : getZoom(region.value, {
        clear: clear.value,
        height: metrics.height,
        scale: metrics.scale,
      }),
)
const moving = computed(() => ready.value && !reducedMotion.value)
const sceneStyle = computed(() => getSceneStyle(zoom.value, moving.value))

// the form page is drawn as large as the clear part allows, so Submit stays left of the fade
const formSite = computed(() => preview.form.site || '')
const formStyle = computed(() => {
  const needs = formSite.value ? 480 : 528
  const least = 0.75 / metrics.scale
  const most = 1 / metrics.scale
  return getSceneStyle(
    Math.min(most, Math.max(least, clear.value / needs)),
    false,
  )
})

/*
 * The welcome story: the sample CRM fills in, its brand comes in, and Flow's
 * cursor points at each change. The pane's copy draws the story's end over
 * the user's own CRM while it glides in, then fades it out.
 */
const frame = computed(() => props.story ?? STORY_DONE)
const storySite = computed(() => getStorySite(props.site))
const storyBrand = computed(() => getStoryBrand(brand.value, storySite.value))
const UNBRANDED = { name: '', logo: '', favicon: '' }
const welcomeBrand = computed(() =>
  frame.value.brand ? storyBrand.value : UNBRANDED,
)
const tabBrand = computed(() => {
  if (props.welcome) return welcomeBrand.value
  return sampleLayer.value ? storyBrand.value : brand.value
})
const doneRows = getStoryRows(STORY_DONE)
const rows = computed(() =>
  props.welcome
    ? getStoryRows(frame.value)
    : getLeadRows(preview, { region: shown.value, person }),
)
const team = computed(() =>
  shown.value === 'team' ? getTeam(preview, me.value) : null,
)

function person(id) {
  return getPerson(id, allUsers.value, getUserLabel)
}

const host = window.location.host
const page = computed(() => {
  if (region.value.page === 'form' && formSite.value) {
    return {
      url: `${formSite.value}/contact`,
      title: brand.value.name || formSite.value,
    }
  }
  if (region.value.page === 'form') {
    const title = preview.form.title || __('Contact us')
    return { url: `${host}/crm-form/${slugOf(title)}`, title }
  }
  return {
    url: `${host}/crm/leads/view/list`,
    title: `${__('Leads')} - ${__('List')}`,
  }
})

/* The welcome copy says where it is, so the pane's copy can start there. */
function place() {
  const rect = box.value?.getBoundingClientRect()
  const rootRect = root.value?.getBoundingClientRect()
  if (!rect || !rootRect) return
  emit('place', {
    left: rect.left,
    top: rect.top,
    fadeTop: rootRect.bottom - rootRect.height * 0.4,
  })
}
if (props.welcome) {
  useResizeObserver(root, () => {
    place()
    aim()
  })
  onBeforeUnmount(place)
}

/* Flow's cursor rests on the element the beat changes, in the root's own pixels. */
const cursor = ref(null)
function aim() {
  if (!props.welcome || !frame.value.beat) return
  const { label, target, pressed } = getStoryCursor(
    frame.value,
    storySite.value,
  )
  const element = root.value?.querySelector(target)
  if (!element) return
  const spot = element.getBoundingClientRect()
  const origin = root.value.getBoundingClientRect()
  // just inside the element's start edge, where its avatar or logo is
  const inset = Math.min(24, spot.width / 2)
  const rtl = getComputedStyle(element).direction === 'rtl'
  cursor.value = {
    x: Math.round((rtl ? spot.right - inset : spot.left + inset) - origin.left),
    y: Math.round(spot.top - origin.top + spot.height / 2),
    label,
    pressed,
  }
}
watch(
  [
    () => frame.value.beat,
    () => frame.value.rows,
    () => frame.value.pressed,
    storySite,
  ],
  aim,
  { flush: 'post' },
)
onMounted(aim)

/* The pane's copy: drawn at the welcome window's place first, then eased into the pane. */
const glide = ref(null)
const sampleLayer = ref(false)
let glideTimer
onMounted(() => {
  const from = props.arriveFrom
  if (props.welcome || !from) return
  const rect = box.value.getBoundingClientRect()
  sampleLayer.value = true
  glide.value = {
    x: from.left - rect.left,
    y: from.top - rect.top,
    moving: false,
  }
  if (reducedMotion.value)
    glide.value = { x: 0, y: 0, moving: false, hidden: true }
  const start = () =>
    afterPaint(() => {
      glide.value = { x: 0, y: 0, moving: true }
      shown.value = target.value
      glideTimer = setTimeout(() => {
        glide.value = null
        sampleLayer.value = false
      }, 560)
    })
  if (ready.value) return start()
  const stop = watch(ready, () => {
    stop()
    start()
  })
})
onBeforeUnmount(() => {
  clearTimeout(glideTimer)
  clearTimeout(fadeTimer)
})

const boxStyle = computed(() => {
  const style = {
    insetInlineStart: `${boxLeft.value}px`,
    top: props.welcome ? `-${INSET}px` : '0px',
    width: `${boxWidth.value}px`,
    height: props.welcome ? `${viewHeight.value - HEADER}px` : '100%',
  }
  if (!glide.value) return style
  const { x, y, moving, hidden } = glide.value
  return {
    ...style,
    transform: x || y ? `translate(${x}px, ${y}px)` : undefined,
    opacity: hidden ? 0 : 1,
    transition: !moving
      ? 'none'
      : reducedMotion.value
        ? 'opacity 200ms ease-out'
        : 'transform 500ms cubic-bezier(.2,.8,.2,1)',
  }
})

// the frame stops opening: what the camera and the cursor measured moved
function settled() {
  measure()
  aim()
}

function afterPaint(callback) {
  requestAnimationFrame(() => requestAnimationFrame(callback))
}

function slugOf(title) {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'contact-us'
  )
}
</script>

<style scoped>
/* the pane's copy takes over from the welcome window: it does not open again */
.flow-setup-preview-arrived :deep(.setup-preview-open) {
  animation: none;
}
</style>
