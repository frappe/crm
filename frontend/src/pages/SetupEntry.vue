<template>
  <FlowSetup
    v-if="flowPath"
    :key="visit"
    @guided="openGuided"
    @welcome="openWelcome"
  />
  <Setup v-else @flow="openWelcome" />
</template>

<script setup>
import { defineAsyncComponent, ref } from 'vue'
import { useRouter } from 'vue-router'

// The first System Manager of a new site, with Flow ready, gets the Flow-led
// setup (boot `flow_setup_eligible`); everyone else gets guided Setup.
const FlowSetup = defineAsyncComponent(
  () => import('@/components/FlowSetup/FlowSetup.vue'),
)
const Setup = defineAsyncComponent(() => import('@/pages/Setup.vue'))

const router = useRouter()
const flowPath = ref(Boolean(window.flow_setup_eligible))
// each way back to the welcome starts a fresh Flow setup (state, chat)
const visit = ref(0)

/* "Set up myself", the AI-failure fallback, or a reload after either: guided Setup at `step`. */
async function openGuided(step) {
  await router.replace({ name: 'Setup', query: step ? { step } : {} })
  flowPath.value = false
}

/* "Use Flow instead" or "Back to start", once reopen_welcome cleared the mode. */
async function openWelcome() {
  await router.replace({ name: 'Setup', query: {} })
  visit.value += 1
  flowPath.value = true
}
</script>
