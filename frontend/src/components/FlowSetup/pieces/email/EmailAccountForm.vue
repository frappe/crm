<template>
  <!-- a picked provider's filled button is a box, so it sits 16px down like text does -->
  <form
    novalidate
    :class="selected && !piece.formNote && 'pt-2'"
    @submit.prevent="create"
  >
    <div v-if="piece.formNote" :class="ROW" class="text-ink-gray-6">
      {{ piece.formNote }}
    </div>
    <!-- ghost buttons: pulled back by their padding, so the icons line up with Flow's text -->
    <div class="-ms-2 flex flex-wrap items-center gap-2" role="group">
      <Button
        v-for="service in INBOX_SERVICES"
        :key="service.name"
        :variant="selected?.name === service.name ? 'subtle' : 'ghost'"
        :label="service.label || service.name"
        :aria-pressed="selected?.name === service.name"
        :disabled="saving"
        @click="pick(service)"
      >
        <template #prefix>
          <img :src="service.icon" alt="" class="size-4 object-contain" />
        </template>
      </Button>
    </div>
    <template v-if="selected">
      <p class="mt-4 text-p-base text-ink-gray-6">
        {{ selected.info }}
        <a
          :href="selected.link"
          target="_blank"
          rel="noopener"
          class="text-ink-gray-8 underline"
        >
          {{ __('here') }}
        </a>
      </p>
      <div class="mt-4 grid grid-cols-2 gap-4">
        <FormControl
          v-for="field in fields"
          :key="field.name"
          v-model="values[field.name]"
          :label="field.label"
          :name="field.name"
          :type="field.type"
          :placeholder="field.placeholder"
          :disabled="saving"
        />
      </div>
      <ErrorMessage v-if="error" class="mt-3" :message="error" />
    </template>
    <div
      class="mt-5 flex flex-wrap items-center gap-2"
      :class="!selected && '-mb-2 -ms-2'"
    >
      <Button
        v-if="selected"
        type="submit"
        variant="solid"
        :label="__('Connect')"
        :loading="saving"
      />
      <Button
        v-if="oneClickButtons.length"
        variant="ghost"
        :label="__('Back')"
        :disabled="saving"
        @click="email.openConnect()"
      />
      <Button
        v-if="isChange"
        variant="ghost"
        :label="__('Keep it as it was')"
        @click="email.keepAsItWas()"
      />
      <Button
        v-else
        variant="ghost"
        :label="__('Skip email')"
        :disabled="saving || isBusy"
        @click="email.skip()"
      />
      <span v-if="!selected" class="ms-auto text-base text-ink-gray-5">
        {{ __('Pick your mail provider') }}
      </span>
    </div>
  </form>
</template>

<script setup>
import {
  customProviderFields,
  popularProviderFields,
  services,
  validateInputs,
} from '@/components/Settings/emailConfig'
import { errorText } from '@framework/ui/components/EmailAccounts/services'
import { Button, ErrorMessage, FormControl, call } from 'frappe-ui'
import { computed, inject, reactive, ref } from 'vue'

const ROW = 'flex min-h-10 items-center gap-3 text-base'
// these only send, so they cannot be the inbox the piece reads
const SENDING_ONLY = ['Sendgrid', 'SparkPost']
const INBOX_SERVICES = services.filter(
  (service) => !SENDING_ONLY.includes(service.name),
)

const email = inject('emailPiece')
const { piece, oneClickButtons, isChange, isBusy } = email

const selected = ref(
  INBOX_SERVICES.find((service) => service.name === piece.formService) ?? null,
)
const fields = computed(() =>
  selected.value.custom ? customProviderFields : popularProviderFields,
)
// receives and sends; finish_email_setup makes it the default and owns the leads switch
const values = reactive({
  email_account_name: '',
  // from the Gmail step: a personal address connects with an app password
  email_id: piece.formEmail,
  password: '',
  api_key: '',
  api_secret: '',
  frappe_mail_site: '',
  enable_incoming: true,
  enable_outgoing: true,
  default_incoming: false,
  default_outgoing: false,
  create_lead_from_incoming_email: false,
})
const saving = ref(false)
const error = ref('')

function pick(service) {
  selected.value = service
  error.value = ''
}

async function create() {
  error.value = validateInputs(values, selected.value.custom)
  if (error.value || saving.value) return
  saving.value = true
  const service = selected.value.name
  try {
    const name = await call('crm.api.settings.create_email_account', {
      data: { ...values, service },
    })
    email.formCreated(service, {
      name,
      email_id: values.email_id,
      enable_outgoing: 1,
    })
  } catch (failure) {
    error.value =
      errorText(failure) ||
      __('Failed to create email account: invalid credentials')
    saving.value = false
  }
}
</script>
