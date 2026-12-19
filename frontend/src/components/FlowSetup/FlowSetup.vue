<template>
  <div class="h-screen overflow-hidden bg-surface-base">
    <FlowSetupWelcome v-if="state.phase === 'welcome'">
      <template #window="{ story, forward }">
        <FlowSetupPreview
          welcome
          :story
          :forward
          :site="suggestedSite"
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
          ref="chat"
          class="flex w-[55%] min-w-0 shrink-0 flex-col"
          :style="leave.chat"
        >
          <FlowSetupTranscript class="min-h-0 flex-1" />
          <FlowSetupComposer />
        </div>
        <FlowSetupPreview
          class="min-w-0 flex-1"
          :arrive-from="arriveFrom"
          :site="suggestedSite"
          :expanded="expanded"
          :room="chatRoom"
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
import { createSetupAgent } from './setupAgent'
import {
  openHome as openHomeAfter,
  preloadHome,
  returnToConnector,
} from '@/components/Setup/handOver'
import { useDemoData } from '@/composables/demoData'
import { useElementSize, usePreferredReducedMotion } from '@vueuse/core'
import { LoadingIndicator, usePageMeta } from 'frappe-ui'
import { computed, onBeforeUnmount, provide, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const emit = defineEmits(['guided', 'welcome'])

const { isDemoDataCreated } = useDemoData()
const setup = createFlowSetup({
  onGuided: (step) => emit('guided', step),
  onWelcome: () => emit('welcome'),
  hasSampleData: isDemoDataCreated,
})
const { state } = setup
provide('flowSetup', setup)
provide('setupPreview', setup.setupPreview)

// typed messages go to Flow's crm/setup agent, which can fill the open piece
const agent = createSetupAgent(setup)
Object.assign(setup, {
  answer: agent.answer,
  retry: agent.retry,
  settle: agent.settle,
})
onBeforeUnmount(agent.dispose)

// a quick status load shows nothing; a slow one shows a spinner
const slow = ref(false)
// the welcome window's place: the preview pane's window glides in from there
const arriveFrom = ref(null)
// the website the welcome story reads: the one guessed from the user's email
const suggestedSite = computed(() => setup.status.data?.suggested_website || '')
// the empty space after the chat's text (FlowSetupTranscript: max-w-[672px] px-4): wide pieces' windows grow into it
const chat = ref(null)
const { width: chatWidth } = useElementSize(chat)
const chatRoom = computed(() => Math.max(0, chatWidth.value - 672) / 2 + 16)
const slowTimer = setTimeout(() => (slow.value = true), 400)

/*
 * "Open your CRM": the chat slides out to the left while the preview window
 * grows into the CRM at 1:1; its `expanded` event opens Home, loaded meanwhile.
 * Reduced motion fades the page out instead.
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
    if (motion.value === 'reduce') return fadeOut()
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
  if (motion.value === 'reduce') {
    return { page: { opacity: 0, transition: 'opacity 200ms ease-out' } }
  }
  const faded = { opacity: 0, transition: LEAVE }
  return { header: faded, chat: { ...faded, transform: 'translateX(-96px)' } }
})

function openHome() {
  return openHomeAfter(router, shellReady)
}

onBeforeUnmount(() => {
  clearTimeout(slowTimer)
  clearTimeout(fadeTimer)
})

usePageMeta(() => ({ title: __('Set up Frappe CRM') }))
</script>
