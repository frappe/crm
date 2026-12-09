<template>
  <Dialog v-model:open="show" bare>
    <TrialFeedbackForm :submit="submit" @close="show = false" />
  </Dialog>
</template>

<script setup>
import TrialFeedbackForm from '@/components/Modals/TrialFeedbackForm.vue'
import { useTelemetry } from '@framework/ui/telemetry'
import { Dialog, call } from 'frappe-ui'

const show = defineModel({ type: Boolean })
const { capture } = useTelemetry()

// Reaches Frappe even with telemetry off; Pulse only gets a copy
function submit(feedback) {
  capture('trial_feedback', feedback)
<<<<<<< HEAD
  return call('crm.api.trial_feedback.submit_trial_feedback', feedback)
=======
  return call(
    'frappe.integrations.frappe_providers.trial_feedback.submit_trial_feedback',
    { ...feedback, app: 'crm' },
  )
>>>>>>> ad3da1e (feat: send trial feedback through the framework)
}
</script>
