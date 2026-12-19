<template>
  <div class="h-screen bg-surface-base">
    <FlowSetupWelcome v-if="state.phase === 'welcome'" />
    <div v-else-if="state.phase === 'chat'" class="flex h-full flex-col">
      <FlowSetupHeader />
      <div class="flex min-h-0 flex-1">
        <div class="flex w-[60%] min-w-0 shrink-0 flex-col">
          <FlowSetupTranscript class="min-h-0 flex-1" />
          <FlowSetupComposer />
        </div>
        <FlowSetupPreview class="min-w-0 flex-1" />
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
import { LoadingIndicator, usePageMeta } from 'frappe-ui'
import { onBeforeUnmount, provide, ref } from 'vue'

const emit = defineEmits(['guided'])

const setup = createFlowSetup({ onGuided: (step) => emit('guided', step) })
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
const slowTimer = setTimeout(() => (slow.value = true), 400)
onBeforeUnmount(() => clearTimeout(slowTimer))

usePageMeta(() => ({ title: __('Set up Frappe CRM') }))
</script>
