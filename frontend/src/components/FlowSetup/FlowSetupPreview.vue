<template>
  <div
    ref="root"
    class="relative text-start"
    :class="welcome && '-mx-6 h-full'"
    :style="reachStyle"
    @animationend="settled"
  >
    <div
      ref="box"
      class="flow-setup-window absolute start-0 top-0"
      :class="[
        expanded ? 'flow-setup-window-expanded' : 'flow-setup-window-fit',
        glide && 'z-40',
        arriveFrom && 'flow-setup-preview-arrived',
        welcome &&
          'transition-opacity duration-200 ease-out motion-reduce:transition-none',
        welcome && !forward && 'opacity-85',
      ]"
      :style="boxStyle"
    >
      <SetupPreviewFrame
        class="!p-10"
        :url="page.url"
        :tabs="[{ title: page.title, active: true }]"
        :user="{ name: me.name, image: me.image }"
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
              :planned-faint="shown === 'owners' && !play.applied"
              :applied="play.applied"
              :hot="play.hot"
              :page="expanded ? 'home' : 'leads'"
            />
            <!-- while Flow applies a save, everything but the region is veiled -->
            <div
              v-if="veil"
              aria-hidden="true"
              class="pointer-events-none absolute z-20 border-outline-gray-1 transition-opacity duration-300"
              :class="play.on ? 'opacity-70' : 'opacity-0'"
              :style="veil"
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
          <!-- Flow applying a save: its cursor, in the app's pixels -->
          <FlowSetupCursor
            v-bind="cursorSpot"
            :label="play.label"
            :shown="play.on"
            :pressed="play.pressed"
          />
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

    <!-- above the window: what it shows, whether that is a draft, and where the setting is kept -->
    <div
      v-if="!welcome"
      class="absolute inset-x-0 top-0 flex h-9 items-center gap-2 px-10 transition-opacity duration-300"
      :class="glide && 'opacity-0'"
    >
      <span class="truncate text-base text-ink-gray-5">
        {{ __('Your CRM · {0}', [bar.title]) }}
      </span>
      <Badge v-if="bar.draft" theme="amber" :label="__('Draft')" />
      <span
        v-if="bar.stored"
        class="flex shrink-0 items-center gap-1 text-base text-ink-gray-5"
      >
        <span class="lucide-settings size-4" aria-hidden="true" />
        {{ __('Settings') }}
        <span
          class="lucide-chevron-right size-4 text-ink-gray-4 rtl:rotate-180"
          aria-hidden="true"
        />
        {{ bar.stored }}
      </span>
    </div>
    <!-- under the window: what Flow is doing, then Done -->
    <div
      v-if="!welcome"
      role="status"
      :aria-hidden="!play.on"
      class="absolute bottom-0 start-10 z-40 flex h-10 items-center gap-1.5 text-base text-ink-gray-6 transition-opacity duration-200"
      :class="!play.on && 'opacity-0'"
    >
      <span
        v-if="play.done"
        class="lucide-check size-4 text-ink-green-5"
        aria-hidden="true"
      />
      <FlowIcon v-else class="size-4" aria-hidden="true" />
      {{ play.done ? __('Done') : __('Applying…') }}
    </div>
  </div>
</template>

<script setup>
import CRMLogo from '@/components/Icons/CRMLogo.vue'
import FlowIcon from '@/components/Icons/FlowIcon.vue'
import FlowSetupCursor from './FlowSetupCursor.vue'
import PreviewApp from './preview/PreviewApp.vue'
import PreviewForm from './preview/PreviewForm.vue'
import { useApplyPlay } from './preview/applyPlay'
import {
  EASE,
  REGIONS,
  SCALE,
  getBoxPlace,
  getGlideStart,
  getEmptyRegionKey,
  getRegionKey,
  getSceneStyle,
  getSpot,
  getVeilStyle,
  getZoom,
} from './preview/previewCamera'
import {
  getLeadRows,
  hasLeadRows,
  getTeam,
  getPerson,
} from './preview/previewRows'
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
import { Avatar, Badge } from 'frappe-ui'
import {
  usePreferredReducedMotion,
  useElementSize,
  useResizeObserver,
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
  /** How far the pane reaches back into the chat column, in px, for a wide piece (FlowSetup.vue). */
  reach: { type: Number, default: 0 },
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

const motion = usePreferredReducedMotion()
const reducedMotion = computed(() => motion.value === 'reduce')

const root = ref(null)
// the box around the window (previewCamera.js); the app inside is drawn at SCALE (see the style)
const { width: rootWidth } = useElementSize(root, {
  width: window.innerWidth,
  height: 0,
})
const box = ref(null)
const app = ref(null)

/* The app area in app pixels, and how large the frame draws one of them on screen. */
const metrics = reactive({ scale: 1, width: 0, height: 0 })
const ready = ref(false)
useResizeObserver(app, measure)
// the frame opens from 0.98: measure again once it stands still
function measure() {
  const element = app.value
  if (!element?.offsetWidth) return
  metrics.scale =
    element.getBoundingClientRect().width / element.offsetWidth || 1
  metrics.width = element.offsetWidth
  metrics.height = element.offsetHeight
  // motion starts once the first frame is in place: no slide-in on load
  if (!ready.value) afterPaint(() => (ready.value = true))
}

/* The region the open piece frames; `shown` is the one on screen. Reduced motion crossfades. */
const target = computed(() => {
  if (props.welcome) return 'overview'
  const key = getRegionKey(preview.region)
  return hasLeadRows(preview, key) ? key : getEmptyRegionKey(key)
})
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
        width: metrics.width,
        height: metrics.height,
        scale: metrics.scale,
      }),
)
const moving = computed(() => ready.value && !reducedMotion.value)
const sceneStyle = computed(() => getSceneStyle(zoom.value, moving.value))

// a wide piece's window grows back over the chat column's empty end
const reachStyle = computed(() => {
  if (props.welcome) return null
  return {
    marginInlineStart: `-${props.reach}px`,
    transition: moving.value ? `margin-inline-start ${EASE}` : 'none',
  }
})

// the form page is drawn as large as the window allows, so Submit stays inside it
const formSite = computed(() => preview.form.site || '')
const formStyle = computed(() => {
  const needs = formSite.value ? 480 : 528
  const least = 0.75 / metrics.scale
  const most = 1 / metrics.scale
  return getSceneStyle(
    Math.min(most, Math.max(least, metrics.width / needs)),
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

// Flow applies a save: the preview plays it (applyPlay.js)
const setup = inject('flowSetup', null)
const play = useApplyPlay(
  () => (props.welcome ? null : setup?.state.working),
  () => shown.value,
)
const veil = computed(() => (props.expanded ? null : getVeilStyle(shown.value)))
const cursorSpot = computed(() =>
  getSpot(play.region, {
    zoom: zoom.value,
    width: metrics.width,
    height: metrics.height,
  }),
)

const rows = computed(() =>
  props.welcome
    ? getStoryRows(frame.value)
    : getLeadRows(preview, { region: shown.value, person }),
)
const team = computed(() =>
  shown.value === 'team' ? getTeam(preview, me.value) : null,
)

/*
 * The bar's title, Draft while the window shows a brand, rows or owners not
 * saved yet, and where a setting kept in Settings lives (the preview shows
 * its result).
 */
const SETTINGS = {
  email: () => __('Email accounts'),
  team: () => __('Users'),
  owners: () => __('Assignment rules'),
}
const bar = computed(() => ({
  title:
    region.value.page === 'form'
      ? __('Public form')
      : shown.value === 'brand'
        ? __('Brand')
        : __('Leads'),
  draft: !play.applied && hasDraft(),
  stored: SETTINGS[preview.region]?.() ?? '',
}))

// what the window shows and the server does not hold yet
function hasDraft() {
  const saved = setup?.status.data ?? {}
  if (shown.value === 'brand') return isBrandDraft(brand.value, saved.brand)
  if (shown.value === 'team') {
    const sent = (saved.invitations ?? []).map((invite) => invite.email)
    return preview.invites.some((invite) => !sent.includes(invite.email))
  }
  if (region.value.page === 'form') return false
  return rows.value.some(
    (row) => row.draft || (row.planned && shown.value === 'owners'),
  )
}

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
  if (!rect) return
  const { left, top, width, height } = rect
  emit('place', { left, top, width, height })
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

/*
 * The pane's copy: drawn at the welcome window's place and size first, then
 * eased into the pane. The app inside reflows as the window narrows.
 */
const glide = ref(null)
const sampleLayer = ref(false)
let glideTimer
onMounted(() => {
  const from = props.arriveFrom
  if (props.welcome || !from) return
  const rect = box.value.getBoundingClientRect()
  const rtl = getComputedStyle(box.value).direction === 'rtl'
  sampleLayer.value = true
  glide.value = {
    ...getGlideStart(from, rect, rtl),
    width: from.width,
    height: from.height,
    moving: false,
  }
  if (reducedMotion.value)
    glide.value = { x: 0, y: 0, moving: false, hidden: true }
  const start = () =>
    afterPaint(() => {
      const { width, height } = rect
      glide.value = { x: 0, y: 0, width, height, moving: true }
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
    '--flow-setup-scale': SCALE,
    ...getBoxPlace({ welcome: props.welcome, viewWidth: rootWidth.value }),
  }
  if (!glide.value) return style
  const { x, y, width, height, moving, hidden } = glide.value
  return {
    ...style,
    ...(width && { width: `${width}px`, height: `${height}px` }),
    transform: x || y ? `translate(${x}px, ${y}px)` : undefined,
    opacity: hidden ? 0 : 1,
    transition: !moving
      ? 'none'
      : reducedMotion.value
        ? 'opacity 200ms ease-out'
        : ['transform', 'width', 'height']
            .map((property) => `${property} 500ms cubic-bezier(.2,.8,.2,1)`)
            .join(', '),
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

function isBrandDraft(draft, saved = {}) {
  return (
    draft.name !== (saved.brand_name ?? '') ||
    draft.logo !== (saved.brand_logo ?? '') ||
    draft.favicon !== (saved.favicon ?? '')
  )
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

/*
 * The shared frame (@framework/ui SetupFlow/SetupPreviewFrame.vue) draws a
 * stack of windows, the front one flush against the screen's end edge, and
 * lays the app out wider than it shows: its drawing's inline width, height
 * and transform come from its own scale, which these rules override. On the Flow
 * screens one window stands alone with four rounded corners, and the app is
 * laid out exactly as wide and tall as the window over --flow-setup-scale.
 */
.flow-setup-window :deep([data-slot='setup-preview-layer']) {
  display: none;
}
.flow-setup-window :deep([data-slot='setup-preview-window']) {
  border-inline-end-width: 1px;
  border-radius: var(--radius-8);
}
.flow-setup-window-fit :deep([data-slot='setup-preview-drawing']) {
  width: calc(100% / var(--flow-setup-scale)) !important;
  height: calc(100% / var(--flow-setup-scale)) !important;
  transform: scale(var(--flow-setup-scale)) !important;
}
/*
 * "Open your CRM" grows the window to the screen while the frame eases the
 * scale to 1: laid out a screen wide, the app fills the window all the way.
 * At the end the drawing is taller than the screen; Home is drawn from the
 * top, so the part below is clipped.
 */
.flow-setup-window-expanded :deep([data-slot='setup-preview-drawing']) {
  width: 100vw !important;
  height: max(100vh, calc(100% / var(--flow-setup-scale))) !important;
}
</style>
