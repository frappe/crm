<template>
  <div class="flex min-h-0 flex-1 flex-col p-8 max-sm:p-4">
    <EmailAccounts
      v-model:dirty="disableSettingModalOutsideClick"
      doctype=""
      :extra-fields="['create_lead_from_incoming_email']"
      @created="onCreated"
    />
  </div>
</template>

<script setup lang="ts">
import { EmailAccounts } from '@framework/ui/components/EmailAccounts'
import { useTelemetry } from '@framework/ui/telemetry'
import { useCrmOnboarding } from '@/composables/onboarding'
import { disableSettingModalOutsideClick } from '@/composables/settings'
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'

const { capture } = useTelemetry()
const { completeStep } = useCrmOnboarding()
const router = useRouter()
const SIGN_IN_PARAMS = [
  'email_oauth',
  'email_oauth_mailbox',
  'email_oauth_provider',
]

// the panel has read the sign-in result; drop it so the next Settings page change doesn't restore it
onMounted(() => {
  const { path, query, hash } = router.currentRoute.value
  if (!query.email_oauth) return
  const rest = { ...query }
  for (const param of SIGN_IN_PARAMS) delete rest[param]
  router.replace({ path, query: rest, hash })
})

function onCreated(service: string) {
  completeStep('connect_your_email')
  capture('email_account_created', { provider: service || 'Custom' })
}
</script>
