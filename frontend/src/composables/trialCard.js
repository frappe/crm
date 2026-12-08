import { getBilling } from '@frappe/cloud-sdk/api'
import { useTelemetry } from '@framework/ui/telemetry'
import { computed, ref, watch } from 'vue'
import {
  cloudSettingsOpen,
  isCloudSettingsAvailable,
} from '@/composables/cloudSettings'

const CACHE_MS = 6 * 60 * 60 * 1000
const CACHE_KEY = 'crm-trial-card'

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
  } catch {
    return null
  }
}

const isFresh = (cached) => cached && Date.now() - cached.fetchedAt < CACHE_MS

async function loadTrial() {
  const { trial } = await getBilling()
  const cached = { trial: trial ?? null, fetchedAt: Date.now() }
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cached))
  } catch {
    // storage blocked, the next load fetches again
  }
  return cached.trial
}

// Overlapping callers share one request
let pending = null
function fetchTrial() {
  pending ??= loadTrial().finally(() => (pending = null))
  return pending
}

export function useTrialCard() {
  const enabled = isCloudSettingsAvailable()
  const cached = readCache()
  // A stale trial stays on screen if the refresh fails
  const trial = ref(cached?.trial ?? null)

  const refresh = () =>
    fetchTrial()
      .then((value) => (trial.value = value))
      .catch(() => {})

  if (enabled && !isFresh(cached)) refresh()

  // Choosing a plan in the billing dialog ends the trial
  watch(cloudSettingsOpen, (open, wasOpen) => {
    if (wasOpen && !open && enabled) refresh()
  })

  const visibleTrial = computed(() => (enabled ? trial.value : null))

  return { trial: visibleTrial }
}

/** True during a running trial; feedback is sent through Pulse, so it needs telemetry on. */
export function useCanSendTrialFeedback() {
  const { trial } = useTrialCard()
  const telemetry = useTelemetry()
  return computed(
    () => !!trial.value && trial.value.state !== 'Ended' && telemetry.isEnabled,
  )
}
