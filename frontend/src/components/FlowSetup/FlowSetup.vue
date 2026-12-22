<template>
  <div class="h-screen overflow-hidden bg-surface-base">
    <FlowSetupWelcome v-if="state.phase === 'welcome'" :style="leave.page">
      <template #window="{ story, forward }">
        <FlowSetupPreview
          welcome
          :story
          :forward
          @place="arriveFrom = $event"
        />
      </template>
    </FlowSetupWelcome>
    <div
      v-else-if="state.phase === 'chat'"
      class="flex h-full flex-col"
      :style="leave.page"
      :inert="state.opening"
    >
      <FlowSetupHeader :style="leave.header" />
      <div class="flex min-h-0 flex-1">
        <div
          class="relative z-10 flex min-w-0 shrink-0 flex-col"
          :style="[{ width: `${CHAT_SHARE * 100}%` }, leave.chat]"
        >
          <FlowSetupTranscript class="min-h-0 flex-1" :style="chatInset" />
          <FlowSetupComposer />
        </div>
        <FlowSetupPreview
          class="min-w-0 flex-1"
          :arrive-from="arriveFrom"
          :expanded="expanded"
          :reach
          @expanded="openHome"
        />
      </div>
    </div>
    <div v-else-if="slow" class="grid h-full place-items-center">
      <LoadingIndicator class="size-5 text-ink-gray-5" />
    </div>
  </div>
</template>

<script setup>
import FlowSetupComposer from './FlowSetupComposer.vue'
import FlowSetupHeader from './FlowSetupHeader.vue'
import FlowSetupPreview from './FlowSetupPreview.vue'
import FlowSetupTranscript from './FlowSetupTranscript.vue'
import FlowSetupWelcome from './FlowSetupWelcome.vue'
import { createFlowSetup } from './flowSetup'
import {
  CHAT_SHARE,
  EASE,
  getChatInset,
  getReach,
} from './preview/previewCamera'
import { createSetupAgent } from './setupAgent'
import {
  openHome as openHomeAfter,
  preloadHome,
  returnToConnector,
} from '@/components/Setup/handOver'
import { useDemoData } from '@/composables/demoData'
import { globalStore } from '@/stores/global'
import { usePreferredReducedMotion, useWindowSize } from '@vueuse/core'
import { LoadingIndicator, usePageMeta } from 'frappe-ui'
import { computed, onBeforeUnmount, provide, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const emit = defineEmits(['guided', 'welcome'])

const { isDemoDataCreated } = useDemoData()
const { $socket } = globalStore()
const setup = createFlowSetup({
  onGuided: (step) => emit('guided', step),
  onWelcome: () => emit('welcome'),
  hasSampleData: isDemoDataCreated,
  socket: $socket,
})
onBeforeUnmount(setup.dispose)
const { state } = setup
provide('flowSetup', setup)
provide('setupPreview', setup.setupPreview)

// typed messages go to Flow's crm/setup agent, which can fill the open piece
const agent = createSetupAgent(setup)
Object.assign(setup, {
  answer: agent.answer,
  answerFollowUp: agent.answerFollowUp,
  asking: agent.asking,
  drafting: agent.drafting,
  approveDraft: agent.approveDraft,
  stopDraft: agent.stopDraft,
  idle: agent.idle,
  retry: agent.retry,
  settle: agent.settle,
})
onBeforeUnmount(agent.dispose)

// a quick status load shows nothing; a slow one shows a spinner
const slow = ref(false)
// the welcome window's place: the preview pane's window glides in from there
const arriveFrom = ref(null)
// the website the welcome story reads: the one guessed from the user's email
const slowTimer = setTimeout(() => (slow.value = true), 400)

/*
 * "Open your CRM": the chat slides out to the left while the preview window
 * grows into the CRM at 1:1; its `expanded` event opens Home, loaded meanwhile.
 * Reduced motion, and "Skip for now" on the welcome, fade the page out instead.
 */
const router = useRouter()
const motion = usePreferredReducedMotion()
const LEAVE = 'transform 560ms cubic-bezier(.2,.8,.2,1), opacity 240ms ease-out'
const expanded = ref(false)
const leaving = ref(false)
let shellReady = Promise.resolve()
let fadeTimer

watch(
  () => state.opening,
  (opening) => {
    if (!opening || returnToConnector()) return
    shellReady = preloadHome()
    if (isFaded()) return fadeOut()
    leaving.value = true
    expanded.value = true
  },
)

// Home is loaded before the page fades, so the fade is the only blank
async function fadeOut() {
  await shellReady
  leaving.value = true
  fadeTimer = setTimeout(openHome, 200)
}

const leave = computed(() => {
  if (!leaving.value) return {}
  if (isFaded()) {
    return { page: { opacity: 0, transition: 'opacity 200ms ease-out' } }
  }
  const faded = { opacity: 0, transition: LEAVE }
  return { header: faded, chat: { ...faded, transform: 'translateX(-96px)' } }
})

/*
 * A wide piece's preview reaches back into the empty end of the chat column;
 * the chat's text keeps its place, and its scroller ends beside the window.
 */
const { width: viewWidth } = useWindowSize()
const reach = computed(() =>
  getReach(setup.setupPreview.wide, viewWidth.value * CHAT_SHARE),
)
const chatInset = computed(() => {
  const inset = `${getChatInset(reach.value)}px`
  return {
    marginInlineEnd: inset,
    paddingInlineStart: inset,
    transition:
      motion.value === 'reduce'
        ? 'none'
        : ['margin', 'padding'].map((side) => `${side} ${EASE}`).join(', '),
  }
})

function isFaded() {
  return motion.value === 'reduce' || state.phase === 'welcome'
}

function openHome() {
  return openHomeAfter(router, shellReady)
}

onBeforeUnmount(() => {
  clearTimeout(slowTimer)
  clearTimeout(fadeTimer)
})

usePageMeta(() => ({ title: __('Set up Frappe CRM') }))
</script>
