<template>
  <Dialog v-model:open="show" bare>
    <TrialFeedbackForm @submit="submit" @close="show = false" />
  </Dialog>
</template>

<script setup>
import TrialFeedbackForm from '@/components/Modals/TrialFeedbackForm.vue'
import { useTelemetry } from '@framework/ui/telemetry'
import { Dialog, call } from 'frappe-ui'

const show = defineModel({ type: Boolean })
const { capture } = useTelemetry()

// A request to be contacted reaches Frappe even with telemetry off
function submit(feedback) {
  capture('trial_feedback', feedback)
  if (!feedback.contact_requested) return
  call('crm.api.trial_feedback.submit_trial_feedback', {
    reasons: feedback.reasons,
    note: feedback.note,
  }).catch((error) => console.error('Could not send trial feedback', error))
}
</script>
