<template>
  <FlowSetup v-if="flowPath" @guided="openGuided" />
  <Setup v-else />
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

/* "Set up myself", the AI-failure fallback, or a reload after either: guided Setup at `step`. */
async function openGuided(step) {
  window.flow_setup_eligible = false
  await router.replace({ name: 'Setup', query: step ? { step } : {} })
  flowPath.value = false
}
</script>
