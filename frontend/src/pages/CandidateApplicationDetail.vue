<template>
  <div
    class="flex h-full flex-col overflow-y-auto bg-surface-white dark:bg-surface-gray-9"
  >
    <!-- Header -->
    <header
      class="flex items-center justify-between border-b border-outline-gray-2 px-6 py-4 dark:border-outline-gray-7"
    >
      <div class="flex items-center gap-3">
        <button
          type="button"
          class="flex size-8 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 dark:border-surface-gray-7 dark:text-ink-gray-3 dark:hover:bg-surface-gray-8"
          @click="$router.back()"
        >
          ←
        </button>
        <div>
          <h1 class="text-lg font-bold text-ink-gray-9 dark:text-ink-white">
            {{ __('Candidate Application Details') }}
          </h1>
          <p class="font-mono text-xs text-ink-gray-5">
            {{ applicationId }}
          </p>
        </div>
      </div>
    </header>

    <div class="p-6">
      <div v-if="loading" class="flex h-64 items-center justify-center">
        <svg
          class="size-8 animate-spin text-indigo-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
        >
          <circle cx="12" cy="12" r="10" stroke-width="4" class="opacity-25" />
          <path
            d="M4 12a8 8 0 018-8v8H4z"
            class="opacity-75"
            fill="currentColor"
          />
        </svg>
      </div>

      <div v-else-if="application" class="mx-auto max-w-3xl space-y-6">
        <!-- Summary & Status Card -->
        <div
          class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div
            class="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4 dark:border-surface-gray-7"
          >
            <div>
              <h2 class="text-xl font-bold text-gray-900 dark:text-ink-white">
                {{ application.applicant_name }}
              </h2>
              <div class="mt-1 text-xs text-gray-500 dark:text-ink-gray-4">
                {{ application.preferred_job_function }} •
                {{ application.preferred_industry }}
              </div>
            </div>

            <span
              class="rounded-full px-3 py-1 text-xs font-semibold"
              :class="statusBadgeClass(application.application_status)"
            >
              {{ application.application_status }}
            </span>
          </div>

          <!-- Status Management -->
          <div class="mt-4 flex flex-wrap items-center gap-2">
            <span
              class="text-xs font-semibold text-gray-500 dark:text-ink-gray-4"
            >
              {{ __('Update Status:') }}
            </span>
            <button
              v-for="status in statuses"
              :key="status"
              type="button"
              :disabled="
                updatingStatus || application.application_status === status
              "
              class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50"
              :class="
                application.application_status === status
                  ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900'
                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-surface-gray-7 dark:bg-surface-gray-9 dark:text-ink-gray-3'
              "
              @click="changeStatus(status)"
            >
              {{ __(status) }}
            </button>
          </div>
        </div>

        <!-- Candidate & Application Information -->
        <div
          class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <h3
            class="mb-4 text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-ink-gray-4"
          >
            {{ __('Candidate Information') }}
          </h3>
          <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Email') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                <a
                  :href="'mailto:' + application.email"
                  class="text-blue-600 hover:underline"
                >
                  {{ application.email }}
                </a>
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Phone') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                <a
                  :href="'tel:' + application.phone"
                  class="text-blue-600 hover:underline"
                >
                  {{ application.phone }}
                </a>
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Current Location') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ application.current_location }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Experience') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ application.experience }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Preferred Job Function') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ application.preferred_job_function }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Preferred Industry') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ application.preferred_industry }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Submitted Date') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{
                  formatDate(application.submitted_on || application.creation)
                }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Source Website') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ application.source_website || '—' }}
              </dd>
            </div>
          </dl>

          <div
            v-if="application.additional_information"
            class="mt-6 border-t border-gray-100 pt-4 dark:border-surface-gray-7"
          >
            <dt class="text-xs font-medium text-gray-500">
              {{ __('Additional Information') }}
            </dt>
            <dd
              class="mt-1.5 whitespace-pre-wrap rounded-xl bg-gray-50 p-3.5 text-sm text-gray-800 dark:bg-surface-gray-9 dark:text-ink-gray-2"
            >
              {{ application.additional_information }}
            </dd>
          </div>
        </div>

        <!-- Private Resume Attachment -->
        <div
          class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <h3
            class="mb-3 text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-ink-gray-4"
          >
            {{ __('Resume Attachment (Private)') }}
          </h3>
          <div
            v-if="application.resume_file || application.resume"
            class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-surface-gray-7 dark:bg-surface-gray-9"
          >
            <div>
              <div
                class="text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{
                  application.resume_file?.file_name || __('Candidate Resume')
                }}
              </div>
              <div class="text-xs text-gray-500">
                {{
                  __('Protected private file — authenticated CRM access only')
                }}
              </div>
            </div>
            <div class="flex items-center gap-2">
              <a
                :href="resumeUrl(true)"
                target="_blank"
                rel="noopener noreferrer"
                class="rounded-lg border border-gray-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 shadow-sm hover:bg-gray-50 dark:border-surface-gray-7 dark:bg-surface-gray-8 dark:text-ink-white"
              >
                {{ __('View Resume') }}
              </a>
              <a
                :href="resumeUrl(false)"
                class="rounded-lg bg-gray-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-black dark:bg-white dark:text-gray-900"
              >
                {{ __('Download Resume') }}
              </a>
            </div>
          </div>
          <div v-else class="text-sm text-gray-500">
            {{ __('No resume attachment found.') }}
          </div>
        </div>
      </div>

      <div v-else class="py-16 text-center text-sm text-gray-500">
        {{ __('Candidate Application not found.') }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { call, toast } from 'frappe-ui'

const props = defineProps({
  applicationId: {
    type: String,
    required: true,
  },
})

const loading = ref(false)
const updatingStatus = ref(false)
const application = ref(null)

const statuses = [
  'Applied',
  'Shortlisted',
  'Under Review',
  'Interview',
  'Selected',
  'Rejected',
]

async function fetchDetail() {
  loading.value = true
  try {
    const res = await call(
      'crm.api.candidate_application.get_candidate_application_detail',
      {
        application_id: props.applicationId,
      },
    )
    application.value = res?.application || null
  } catch (err) {
    toast.error(__('Failed to load candidate application'))
  } finally {
    loading.value = false
  }
}

async function changeStatus(status) {
  updatingStatus.value = true
  try {
    await call('crm.api.candidate_application.update_application_status', {
      application_id: props.applicationId,
      status,
    })
    if (application.value) {
      application.value.application_status = status
    }
    toast.success(__('Application status updated to {0}', [status]))
  } catch (err) {
    toast.error(__('Failed to update application status'))
  } finally {
    updatingStatus.value = false
  }
}

function resumeUrl(inline) {
  return `/api/method/crm.api.candidate_application.download_resume?application_id=${encodeURIComponent(
    props.applicationId,
  )}&inline=${inline ? 1 : 0}`
}

function formatDate(dt) {
  if (!dt) return '—'
  try {
    return new Date(dt).toLocaleString()
  } catch {
    return dt
  }
}

function statusBadgeClass(status) {
  switch (status) {
    case 'Applied':
      return 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
    case 'Shortlisted':
      return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
    case 'Under Review':
      return 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
    case 'Interview':
      return 'bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300'
    case 'Selected':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
    case 'Rejected':
      return 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'
    default:
      return 'bg-gray-100 text-gray-700 dark:bg-surface-gray-7 dark:text-ink-gray-3'
  }
}

onMounted(fetchDetail)
</script>
