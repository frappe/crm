<template>
  <SetupFlow
    v-model:step="stepName"
    :steps="steps"
    :labels="labels"
    @finish="finishSetup"
  >
    <template #brand>
      <!-- grows, so Use Flow sits next to the kit's Skip setup -->
      <div class="flex flex-1 items-center gap-2">
        <CRMLogo class="size-6 shrink-0" aria-hidden="true" />
        <span class="text-base font-medium text-ink-gray-9">{{
          __('Frappe CRM')
        }}</span>
        <Button
          v-if="canUseFlow"
          variant="ghost"
          class="ms-auto"
          :label="__('Use Flow instead')"
          :loading="reopening"
          @click="useFlow"
        >
          <template #prefix>
            <FlowIcon class="size-4" />
          </template>
        </Button>
      </div>
    </template>
    <template #step="{ step, done, skip, handleBack }">
      <div class="flex flex-col">
        <Transition name="step" mode="out-in">
          <KeepAlive :include="['SetupLeads', 'SetupInvite']">
            <component
              :is="step.component"
              :ref="(view) => bindBack(view, handleBack)"
              :key="step.name"
              class="flex-1"
              @done="done"
              @skip="skip"
              @connect-email="stepName = 'connect_email'"
            />
          </KeepAlive>
        </Transition>
      </div>
    </template>
    <template #footer="{ step }">
      <TelemetryConsent
        v-if="step.name !== 'connect_email'"
        app-name="crm"
        class="mx-auto w-full max-w-md"
        :label="__('Help improve Frappe CRM by sharing anonymous usage data')"
        :error-message="__('Could not save your choice. Please try again.')"
      />
    </template>
    <template #preview="{ step }">
      <SetupPreview
        class="h-full"
        :step="step.name"
        :state="previewState"
        :handing-over="handingOver"
        @handed-over="openHome"
      />
    </template>
  </SetupFlow>
</template>

<script setup>
import CRMLogo from '@/components/Icons/CRMLogo.vue'
import FlowIcon from '@/components/Icons/FlowIcon.vue'
import SetupPreview from '@/components/Setup/SetupPreview.vue'
import SetupPassword from '@/components/Setup/SetupPassword.vue'
import SetupEmail from '@/components/Setup/SetupEmail.vue'
import SetupLeads from '@/components/Setup/SetupLeads.vue'
import SetupInvite from '@/components/Setup/SetupInvite.vue'
import {
  openHome as openHomeAfter,
  preloadHome,
  returnToConnector,
} from '@/components/Setup/handOver'
import { reopenWelcome } from '@/components/FlowSetup/flowSetup'
import { Button, call, toast, usePageMeta } from 'frappe-ui'
import { SetupFlow, TelemetryConsent } from '@framework/ui/components/SetupFlow'
import { markRaw, provide, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const emit = defineEmits(['flow'])
const router = useRouter()

// a System Manager who may use the Flow-led setup can go back to its welcome
const canUseFlow = Boolean(window.flow_setup_eligible)
const reopening = ref(false)

async function useFlow() {
  if (reopening.value) return
  reopening.value = true
  try {
    await reopenWelcome()
    emit('flow')
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not open Flow. Try again.'))
  } finally {
    reopening.value = false
  }
}

// the Flow-led setup hands over at the next step it did not cover (?step=);
// a password to set comes first
const stepName = ref(
  window.needs_password_setup ? undefined : useRoute().query.step,
)

const steps = [
  window.needs_password_setup && {
    name: 'set_password',
    required: true,
    component: markRaw(SetupPassword),
  },
  { name: 'connect_email', component: markRaw(SetupEmail) },
  { name: 'bring_leads', component: markRaw(SetupLeads) },
  { name: 'invite_team', component: markRaw(SetupInvite) },
].filter(Boolean)

const labels = {
  back: __('Back'),
  skip: __('Skip setup'),
  skipTitle: __('Skip setup?'),
  skipMessage: __(
    "You won't see this guided setup again. You can still connect email, import leads and invite your team from Settings.",
  ),
  cancel: __('Cancel'),
  darkMode: __('Switch to dark mode'),
  lightMode: __('Switch to light mode'),
  stepOf: (step, total) => __('Step {0} of {1}', [step, total]),
}

const previewState = reactive({
  passwordLength: 0,
  passwordReady: false,
  provider: null,
  email: '',
  importStage: null,
  importFile: '',
  importRows: 0,
  importProgress: null,
  importResult: null,
  invites: [],
})
provide('setupPreview', previewState)

// The email and leads steps have screens of their own, which Back returns to first
let boundView = null
function bindBack(view, handleBack) {
  if (!view || view === boundView) return
  boundView = view
  handleBack(
    view.back
      ? { canGoBack: () => Boolean(view.canGoBack), back: () => view.back() }
      : null,
  )
}

// From lg up the preview goes Home and grows to fill the screen before Home opens, so setup
// ends without a cut. Below lg the preview is hidden, so Home opens at once.
const handingOver = ref(false)
let shellReady = Promise.resolve()

async function finishSetup() {
  await markSetupDone()
  if (returnToConnector()) return
  if (!window.matchMedia?.('(min-width: 1024px)').matches) return openHome()
  shellReady = preloadHome()
  handingOver.value = true
}

function openHome() {
  return openHomeAfter(router, shellReady)
}

async function markSetupDone() {
  window.crm_setup_pending = false
  try {
    await call('frappe.client.set_value', {
      doctype: 'FCRM Settings',
      name: 'FCRM Settings',
      fieldname: 'setup_completed',
      value: 1,
    })
  } catch (error) {
    console.error('Failed to save setup status', error)
  }
}

usePageMeta(() => ({ title: __('Set up Frappe CRM') }))
</script>

<style scoped>
.step-enter-active,
.step-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}

.step-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.step-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (prefers-reduced-motion: reduce) {
  .step-enter-active,
  .step-leave-active {
    transition: none;
  }
}
</style>
