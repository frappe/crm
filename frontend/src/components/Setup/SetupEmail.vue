<template>
  <div class="flex flex-col">
    <h1 class="text-2xl-semibold text-ink-gray-9">
      {{ __('Connect your email') }}
    </h1>
    <p class="mt-2 text-p-base text-ink-gray-6">
      {{
        __(
          'Send and receive email from the CRM, and keep every conversation on the right lead or deal.',
        )
      }}
    </p>

    <EmailAccounts class="mt-8" doctype="" guided @created="onCreated" />

    <ErrorMessage v-if="error" class="mt-3" :message="error" />

    <div class="mt-auto pt-8">
      <div v-if="connected" class="flex justify-end">
        <Button variant="solid" :label="__('Continue')" @click="finish" />
      </div>
      <div v-else-if="!confirmSkip" class="flex justify-end">
        <Button :label="__('Set up later')" @click="confirmSkip = true" />
      </div>
      <div v-else ref="skipQuestion">
        <Alert
          :title="__('Skip email for now?')"
          :description="
            __(
              'Emails won\'t show on leads and deals, you can\'t reply from the CRM, and incoming mail won\'t create leads. Connect it later from Settings.',
            )
          "
          :icon="false"
          :primary-action="{
            label: __('Connect email'),
            variant: 'solid',
            onClick: () => (confirmSkip = false),
          }"
          :secondary-action="{
            label: __('Skip anyway'),
            onClick: () => emit('skip'),
          }"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { useCrmOnboarding } from '@/composables/onboarding'
import { Alert, Button, ErrorMessage } from 'frappe-ui'
import {
  EmailAccounts,
  useEmailAccounts,
} from '@framework/ui/components/EmailAccounts'
import { errorText } from '@framework/ui/components/EmailAccounts/services'
import { useTelemetry } from '@framework/ui/telemetry'
import { inject, nextTick, ref, watch } from 'vue'

const emit = defineEmits(['done', 'skip'])

const { capture } = useTelemetry()
const { completeStep } = useCrmOnboarding()
const preview = inject('setupPreview', null)

// only used to make the connected mailbox the default
const controller = useEmailAccounts('')

const connected = ref(null)
const error = ref('')
const confirmSkip = ref(false)

// On a short screen the question opens below the fold; the step scrolls to show it.
const skipQuestion = ref(null)
watch(confirmSkip, async (open) => {
  if (!open) return
  await nextTick()
  skipQuestion.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
})

async function onCreated(service, account) {
  connected.value = { service, email: account?.email_id }
  if (preview) {
    preview.provider = service
    preview.email = account?.email_id || ''
  }
  completeStep('connect_your_email')
  capture('email_account_created', { provider: service })
  if (account) await makeDefault(account)
}

// the mailbox connected in setup is the one the CRM sends and receives with
async function makeDefault(account) {
  try {
    for (const kind of ['incoming', 'outgoing']) {
      if (account[`enable_${kind}`] && !account[`default_${kind}`])
        await controller.setDefault(kind, account.name)
    }
  } catch (e) {
    error.value = errorText(e) || __('Could not make it the default account')
  }
}

function finish() {
  emit('done', { provider: connected.value.service })
}
</script>
