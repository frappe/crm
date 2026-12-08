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

    <EmailAccounts
      ref="panel"
      class="mt-8"
      doctype=""
      guided
      @created="onCreated"
    />

    <ErrorMessage v-if="error" class="mt-3" :message="error" />

    <div class="mt-auto pt-8">
      <div v-if="confirmSkip" ref="skipQuestion">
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
      <div
        v-else-if="connected || screen === 'providers'"
        class="flex justify-end gap-2"
      >
        <Button
          v-if="!connected"
          :label="__('Set up later')"
          @click="confirmSkip = true"
        />
        <Button
          v-else
          variant="solid"
          :label="__('Continue')"
          @click="finish"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { useCrmOnboarding } from '@/composables/onboarding'
import { Alert, Button, ErrorMessage, call } from 'frappe-ui'
import { EmailAccounts } from '@framework/ui/components/EmailAccounts'
import {
  errorText,
  isConnectedResult,
} from '@framework/ui/components/EmailAccounts/services'
import { useTelemetry } from '@framework/ui/telemetry'
import { computed, inject, nextTick, ref, watch } from 'vue'

const emit = defineEmits(['done', 'skip'])

const { capture } = useTelemetry()
const { completeStep } = useCrmOnboarding()
const preview = inject('setupPreview', null)

const panel = ref(null)
const screen = computed(() => panel.value?.screen ?? 'providers')
const connected = ref(null)
const error = ref('')
const confirmSkip = ref(false)

const SIGN_IN_SERVICES = {
  google: 'GMail',
  microsoft: 'Outlook.com',
  yahoo: 'Yahoo Mail',
  yandex: 'Yandex.Mail',
}

// read before the panel mounts, as it takes the result off the URL
const params = new URL(window.location.href).searchParams
const signInResult = params.get('email_oauth')
if (signInResult && !isConnectedResult(signInResult))
  capture('setup_email_failed', {
    provider: SIGN_IN_SERVICES[params.get('email_oauth_provider')] || '',
    stage: 'sign_in_return',
    reason: signInResult.slice(0, 64),
  })

// Setup's Back goes one screen back inside the panel before leaving the step
const canGoBack = computed(
  () => !['providers', 'connected'].includes(screen.value),
)
const back = () => panel.value?.back()
defineExpose({ canGoBack, back })

watch(screen, () => {
  confirmSkip.value = false
  document.querySelector('[data-slot=setup-flow-scroll]')?.scrollTo({ top: 0 })
})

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
  capture('email_account_created', {
    provider: service || 'Custom',
    receive_only: Boolean(account && !account.enable_outgoing),
  })
  if (account) await makeDefault(account)
}

// the mailbox connected in setup is the one the CRM sends and receives with
async function makeDefault(account) {
  try {
    const defaults = {}
    for (const kind of ['incoming', 'outgoing']) {
      if (account[`enable_${kind}`] && !account[`default_${kind}`])
        defaults[`default_${kind}`] = 1
    }
    if (!Object.keys(defaults).length) return
    // saving a default un-defaults the other accounts
    await call('frappe.client.set_value', {
      doctype: 'Email Account',
      name: account.name,
      fieldname: defaults,
    })
  } catch (e) {
    error.value = errorText(e) || __('Could not make it the default account')
  }
}

function finish() {
  emit('done', { provider: connected.value.service })
}
</script>
