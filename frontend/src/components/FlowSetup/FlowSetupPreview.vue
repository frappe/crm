<template>
  <div
    ref="root"
    class="relative text-start"
    :class="welcome && '-mx-6 h-full lg:mx-0'"
    :style="reachStyle"
    @animationend="settled"
  >
    <div
      ref="box"
      class="flow-setup-window absolute start-0 top-0"
      :class="[
        expanded && 'flow-setup-window-expanded',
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
            :class="tabBrand.rounded && ROUNDED_ICON"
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
              :sidebar-width="welcome ? welcomeSidebar : SIDEBAR"
              :glow="welcome ? frame.glow : {}"
              :collapsed="region.sidebar === 'rail' && !expanded"
              :planned-faint="shown === 'owners' && !play.applied"
              :applied="play.applied"
              :hot="play.hot"
              :page="appPage"
              :stages="preview.stages"
              :record="recordScene"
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
              :sidebar-width="welcomeSidebar"
            />
          </div>
          <div
            class="absolute inset-0 transition-opacity duration-300 motion-reduce:transition-none"
            :class="region.page === 'form' && !expanded ? '' : 'opacity-0'"
          >
            <div class="origin-top-left" :style="formStyle">
              <PreviewForm
                :form="preview.form"
                :brand
                :site="formSite"
                :lane="clear / formZoom"
              />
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
      <!-- just above the window, riding with it: what it shows, whether that is a draft, and where the setting is kept -->
      <div
        v-if="!welcome"
        class="absolute inset-x-0 flex h-5 items-center gap-2 pe-6 ps-10 transition-opacity duration-300"
        :class="arriving && 'opacity-0'"
        :style="BAR_STYLE"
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
    </div>

    <FlowSetupCursor
      v-if="welcome && cursor"
      :x="cursor.x"
      :y="cursor.y"
      :label="cursor.label"
      :pressed="cursor.pressed"
      :flip="cursor.flip"
      :shown="Boolean(frame.beat)"
    />

    <!-- the window runs off the screen's right edge and fades there, on the welcome and in the pane -->
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-y-0 end-0 z-40 w-20 bg-gradient-to-l from-surface-base transition-opacity duration-300 rtl:bg-gradient-to-r"
      :class="expanded && 'opacity-0'"
    />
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
  BAR_STYLE,
  EASE,
  FADE,
  REGIONS,
  SIDEBAR,
  getAppWidth,
  getBoxPlace,
  getClearWidth,
  getFormZoom,
  getGlideStart,
  getPillWidth,
  getSceneStyle,
  getSpot,
  getVeilStyle,
  getWelcomeSidebar,
  getZoom,
} from './preview/previewCamera'
import { getLeadRows, getTeam, getPerson } from './preview/previewRows'
import { RECORDS, getRecordScene } from './preview/previewRecord'
import { getSavedRows } from './pieces/lists'
import {
  ROUNDED_ICON,
  STORY_BRAND,
  STORY_DONE,
  STORY_SITE,
  getStoryCursor,
  getStoryRows,
  getStoryTeam,
} from './preview/welcomeStory'
import { usersStore } from '@/stores/users'
import { storeToRefs } from 'pinia'
import { SetupPreviewFrame } from '@framework/ui/components/SetupFlow'
import { Avatar, Badge } from 'frappe-ui'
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

// the box around the window (previewCamera.js): both copies draw the same one
const { width: viewWidth, height: viewHeight } = useWindowSize()
const boxPlace = computed(() =>
  getBoxPlace({
    welcome: props.welcome,
    viewWidth: viewWidth.value,
    viewHeight: viewHeight.value,
  }),
)

// the welcome window's sidebar, and the pane's copy of it while it glides in
const welcomeSidebar = computed(() => getWelcomeSidebar(viewWidth.value))

const motion = usePreferredReducedMotion()
const reducedMotion = computed(() => motion.value === 'reduce')

const root = ref(null)
const box = ref(null)
const app = ref(null)
const { width: rootWidth } = useElementSize(root)
// from the box's measured width, so the app stays at 1:1 while the glide widens it
const { width: boxWidth } = useElementSize(box)
const appWidth = computed(() =>
  getAppWidth(boxWidth.value || boxPlace.value.width),
)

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
// a wide piece's reach widens the root, so the clear part grows with it
const clear = computed(() =>
  getClearWidth({
    rootWidth: rootWidth.value,
    boxLeft: boxPlace.value.left,
    scale: metrics.scale,
  }),
)

/* The region the open piece frames; `shown` is the one on screen. Reduced motion crossfades. */
// an empty list keeps the rows framing: its column titles, then the Leads empty state (PreviewLeads)
const target = computed(() => (props.welcome ? 'overview' : preview.region))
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
// the CRM page under the region; the form page is drawn over the Leads list
const appPage = computed(() => {
  if (props.expanded) return 'home'
  return ['deals', 'record'].includes(region.value.page)
    ? region.value.page
    : 'leads'
})
const recordScene = computed(() =>
  region.value.page === 'record'
    ? getRecordScene(
        { ...preview, region: shown.value },
        setup?.status.data ?? {},
      )
    : null,
)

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
const sceneStyle = computed(() =>
  getSceneStyle(
    zoom.value,
    moving.value,
    region.value.fill && !props.expanded ? clear.value : null,
  ),
)

// a wide piece's window grows back over the chat column's empty end
const reachStyle = computed(() => {
  if (props.welcome) return null
  return {
    marginInlineStart: `-${props.reach}px`,
    transition: moving.value ? `margin-inline-start ${EASE}` : 'none',
  }
})

const formSite = computed(() => preview.form.site || '')
const formZoom = computed(() =>
  getFormZoom({
    clear: clear.value,
    embedded: Boolean(formSite.value),
    scale: metrics.scale,
  }),
)
const formStyle = computed(() => getSceneStyle(formZoom.value, false))

/*
 * The welcome story: the sample CRM fills in, its brand comes in, and Flow's
 * cursor points at each change. The pane's copy draws the story's end over
 * the user's own CRM while it glides in, then fades it out.
 */
const frame = computed(() => props.story ?? STORY_DONE)
const storyBrand = STORY_BRAND
const UNBRANDED = { name: '', logo: '', favicon: '' }
const welcomeBrand = computed(() =>
  frame.value.brand ? storyBrand : UNBRANDED,
)
const tabBrand = computed(() => {
  if (props.welcome) return welcomeBrand.value
  return sampleLayer.value ? storyBrand : brand.value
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
    clear: clear.value,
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
const TITLES = {
  form: () => __('Public form'),
  deals: () => __('Deals'),
  record: () => RECORDS[recordScene.value.record].list(),
}
// the review list shows the describe-first draft: nothing in it is saved yet
const isReview = computed(() => setup?.state.open?.key === 'review')
const bar = computed(() => ({
  title: isReview.value
    ? __('draft, nothing saved yet')
    : TITLES[region.value.page]?.() ??
      (shown.value === 'brand' ? __('Brand') : __('Leads')),
  draft: isReview.value || (!play.applied && hasDraft()),
  stored: preview.settings ?? '',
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
  if (region.value.page === 'record') return isRecordDraft(saved)
  if (region.value.page) return isStagesDraft(preview.stages, saved.deal_stages)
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
  if (region.value.page === 'deals') {
    return {
      url: `${host}/crm/deals/view/kanban`,
      title: `${__('Deals')} - ${__('Kanban')}`,
    }
  }
  if (region.value.page === 'record') {
    const { route, title } = RECORDS[recordScene.value.record]
    return { url: `${host}/crm/${route.toLowerCase()}`, title }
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
  emit('place', {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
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
  const { label, target, pressed } = getStoryCursor(frame.value, STORY_SITE)
  const element = root.value?.querySelector(target)
  if (!element) return
  const spot = element.getBoundingClientRect()
  const origin = root.value.getBoundingClientRect()
  // just inside the element's start edge, where its avatar or logo is
  const inset = Math.min(24, spot.width / 2)
  const rtl = getComputedStyle(element).direction === 'rtl'
  const x = (rtl ? spot.right - inset : spot.left + inset) - origin.left
  // the window runs off the right edge: the cursor stays left of its fade; its pill flips before it fades out
  const clear = origin.width - FADE
  cursor.value = {
    x: Math.round(Math.min(x, clear)),
    y: Math.round(spot.top - origin.top + spot.height / 2),
    label,
    pressed,
    flip: x + getPillWidth(label) > clear + FADE / 2,
  }
}
watch(
  [() => frame.value.beat, () => frame.value.rows, () => frame.value.pressed],
  aim,
  { flush: 'post' },
)
onMounted(aim)

/* The pane's copy: drawn at the welcome window's place first, then eased into the pane. */
const glide = ref(null)
// the bar stays out from the first frame until the window lands
const arriving = ref(Boolean(props.arriveFrom))
const sampleLayer = ref(false)
let glideTimer
onMounted(() => {
  const from = props.arriveFrom
  if (props.welcome || !from) return
  const rect = box.value.getBoundingClientRect()
  const rtl = getComputedStyle(box.value).direction === 'rtl'
  sampleLayer.value = true
  // starts as large as the welcome's window, and takes the pane's size as it moves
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
      glide.value = { x: 0, y: 0, moving: true }
      shown.value = target.value
      glideTimer = setTimeout(() => {
        glide.value = null
        arriving.value = false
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
  const { left, top, width, height } = boxPlace.value
  const style = {
    insetInlineStart: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height,
  }
  if (!glide.value) return style
  const {
    x,
    y,
    width: fromWidth,
    height: fromHeight,
    moving,
    hidden,
  } = glide.value
  return {
    ...style,
    width: fromWidth ? `${fromWidth}px` : style.width,
    height: fromHeight ? `${fromHeight}px` : style.height,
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

/* The open menu's rows (the record's statuses, or the open field's) are not the saved list's. */
function isRecordDraft(saved) {
  const { list, open, statuses, choices } = recordScene.value
  if (!list) return isStagesDraft(preview.stages, saved.deal_stages)
  const isStatus = open === 'status'
  const kept = getSavedRows(saved, list).filter(
    (row) => isStatus || !row.closed,
  )
  const labels = (rows) => rows.map((row) => row.label).join('\n')
  return labels(isStatus ? statuses : choices) !== labels(kept)
}

/* The board's stages, in order, are not the saved deal statuses. */
function isStagesDraft(stages, saved = []) {
  const labels = (list) => list.map((stage) => stage.label ?? stage.name)
  return labels(stages).join('\n') !== labels(saved).join('\n')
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
 * The shared frame (@framework/ui SetupFlow/SetupPreviewFrame.vue) draws two
 * windows stacked behind the front one; on the Flow screens it stands alone.
 */
.flow-setup-window :deep([data-slot='setup-preview-layer']) {
  display: none;
}
/*
 * "Open your CRM" grows the window to the screen at 1:1: laid out a screen
 * wide and tall, the app fills the window all the way while it grows.
 */
.flow-setup-window-expanded :deep([data-slot='setup-preview-drawing']) {
  width: 100vw !important;
  height: 100vh !important;
}
</style>
