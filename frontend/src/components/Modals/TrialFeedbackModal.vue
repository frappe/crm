<template>
  <Dialog v-model:open="show" bare>
    <TrialFeedbackForm
      @submit="capture('trial_feedback', $event)"
      @close="show = false"
    />
  </Dialog>
</template>

<script setup>
import TrialFeedbackForm from '@/components/Modals/TrialFeedbackForm.vue'
import { useTelemetry } from '@framework/ui/telemetry'
import { Dialog } from 'frappe-ui'

const show = defineModel({ type: Boolean })
const { capture } = useTelemetry()
</script>
