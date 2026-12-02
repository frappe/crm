<template>
  <div
    class="flex h-full flex-col overflow-y-auto bg-surface-white dark:bg-surface-gray-9"
  >
    <!-- Header -->
    <header
      class="flex flex-wrap items-center justify-between gap-3 border-b border-outline-gray-2 px-6 py-4 dark:border-outline-gray-7"
    >
      <div class="flex items-center gap-3.5">
        <div
          class="flex size-11 items-center justify-center rounded-2xl border border-gray-200 bg-white text-gray-700 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8 dark:text-ink-white"
        >
          <svg
            class="size-5.5 text-gray-700 dark:text-ink-white"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
          >
            <path
              d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
            />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
            <polyline points="10 9 9 9 8 9" />
          </svg>
        </div>
        <div>
          <h1
            class="text-xl font-bold tracking-tight text-gray-900 dark:text-ink-white"
          >
            {{ __('Candidate Applications') }}
          </h1>
          <p class="text-xs text-gray-500 dark:text-ink-gray-4">
            {{ __('Smrikaam Workforce Careers Resume Submissions') }}
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2.5">
        <button
          type="button"
          :disabled="loading"
          class="flex size-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 shadow-sm transition hover:bg-gray-50 dark:border-surface-gray-7 dark:bg-surface-gray-8 dark:text-ink-white dark:hover:bg-surface-gray-7 disabled:opacity-50"
          @click="fetchApplications"
        >
          <svg
            class="size-4"
            :class="{ 'animate-spin': loading }"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
        </button>
      </div>
    </header>

    <div class="space-y-5 p-6">
      <!-- Status Filter Pills -->
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-for="tab in statusTabs"
          :key="tab.value"
          type="button"
          class="rounded-xl border px-3 py-1.5 text-xs font-semibold transition"
          :class="
            selectedStatus === tab.value
              ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900'
              : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-surface-gray-7 dark:bg-surface-gray-8 dark:text-ink-gray-3'
          "
          @click="selectStatus(tab.value)"
        >
          {{ __(tab.label) }}
          <span class="ml-1 opacity-75">({{ tab.count }})</span>
        </button>
      </div>

      <!-- Search & Sort Controls -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="relative w-full max-w-sm">
          <input
            v-model="searchQuery"
            type="text"
            :placeholder="__('Search by applicant name or email...')"
            class="w-full rounded-xl border border-gray-200 bg-white py-2 pl-3.5 pr-9 text-sm text-gray-900 placeholder-gray-400 focus:border-gray-400 focus:outline-none dark:border-surface-gray-7 dark:bg-surface-gray-8 dark:text-ink-white"
            @input="debouncedSearch"
          />
        </div>

        <div class="flex items-center gap-2">
          <label class="text-xs font-medium text-gray-500 dark:text-ink-gray-4">
            {{ __('Sort by Submitted Date:') }}
          </label>
          <select
            v-model="sortOrder"
            class="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 focus:outline-none dark:border-surface-gray-7 dark:bg-surface-gray-8 dark:text-ink-white"
            @change="onFilterChange"
          >
            <option value="desc">{{ __('Newest First') }}</option>
            <option value="asc">{{ __('Oldest First') }}</option>
          </select>
        </div>
      </div>

      <!-- Table -->
      <div
        class="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
      >
        <div class="overflow-x-auto">
          <table
            class="min-w-full divide-y divide-gray-200 text-left text-sm dark:divide-surface-gray-7"
          >
            <thead
              class="bg-gray-50 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:bg-surface-gray-9 dark:text-ink-gray-4"
            >
              <tr>
                <th class="px-4 py-3">{{ __('Applicant Name') }}</th>
                <th class="px-4 py-3">{{ __('Email') }}</th>
                <th class="px-4 py-3">{{ __('Phone') }}</th>
                <th class="px-4 py-3">{{ __('Preferred Job Function') }}</th>
                <th class="px-4 py-3">{{ __('Preferred Industry') }}</th>
                <th class="px-4 py-3">{{ __('Experience') }}</th>
                <th class="px-4 py-3">{{ __('Status') }}</th>
                <th class="px-4 py-3">{{ __('Submitted Date') }}</th>
                <th class="px-4 py-3">{{ __('Source Website') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 dark:divide-surface-gray-7">
              <tr v-if="loading && !applications.length">
                <td
                  colspan="9"
                  class="px-4 py-12 text-center text-sm text-gray-500"
                >
                  {{ __('Loading candidate applications...') }}
                </td>
              </tr>
              <tr v-else-if="!applications.length">
                <td
                  colspan="9"
                  class="px-4 py-12 text-center text-sm text-gray-500"
                >
                  {{ __('No candidate applications found.') }}
                </td>
              </tr>
              <tr
                v-for="app in applications"
                :key="app.name"
                class="cursor-pointer transition hover:bg-gray-50 dark:hover:bg-surface-gray-7"
                @click="openApplication(app.name)"
              >
                <td
                  class="px-4 py-3 font-semibold text-gray-900 dark:text-ink-white"
                >
                  <div>{{ app.applicant_name }}</div>
                  <div class="font-mono text-xs font-normal text-gray-400">
                    {{ app.name }}
                  </div>
                </td>
                <td class="px-4 py-3 text-gray-700 dark:text-ink-gray-3">
                  {{ app.email }}
                </td>
                <td class="px-4 py-3 text-gray-700 dark:text-ink-gray-3">
                  {{ app.phone }}
                </td>
                <td class="px-4 py-3 text-gray-700 dark:text-ink-gray-3">
                  {{ app.preferred_job_function }}
                </td>
                <td class="px-4 py-3 text-gray-700 dark:text-ink-gray-3">
                  {{ app.preferred_industry }}
                </td>
                <td class="px-4 py-3 text-gray-700 dark:text-ink-gray-3">
                  {{ app.experience }}
                </td>
                <td class="px-4 py-3">
                  <span
                    class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    :class="statusBadgeClass(app.application_status)"
                  >
                    {{ app.application_status }}
                  </span>
                </td>
                <td
                  class="px-4 py-3 text-xs text-gray-600 dark:text-ink-gray-4"
                >
                  {{ formatDate(app.submitted_on || app.creation) }}
                </td>
                <td
                  class="px-4 py-3 text-xs text-gray-600 dark:text-ink-gray-4"
                >
                  {{ app.source_website || '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Pagination -->
        <div
          v-if="totalCount > 0"
          class="flex items-center justify-between border-t border-gray-100 px-4 py-3 text-xs text-gray-600 dark:border-surface-gray-7 dark:text-ink-gray-4"
        >
          <div>
            {{
              __('Showing {0} to {1} of {2}', [
                start + 1,
                Math.min(start + pageLength, totalCount),
                totalCount,
              ])
            }}
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              :disabled="start === 0 || loading"
              class="rounded-lg border border-gray-200 px-3 py-1 font-medium disabled:opacity-40 dark:border-surface-gray-7"
              @click="prevPage"
            >
              {{ __('Previous') }}
            </button>
            <button
              type="button"
              :disabled="start + pageLength >= totalCount || loading"
              class="rounded-lg border border-gray-200 px-3 py-1 font-medium disabled:opacity-40 dark:border-surface-gray-7"
              @click="nextPage"
            >
              {{ __('Next') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { call, toast } from 'frappe-ui'

const router = useRouter()

const loading = ref(false)
const applications = ref([])
const totalCount = ref(0)
const start = ref(0)
const pageLength = ref(20)
const selectedStatus = ref('all')
const searchQuery = ref('')
const sortOrder = ref('desc')
const statusCounts = ref({
  total: 0,
  Applied: 0,
  Shortlisted: 0,
  'Under Review': 0,
  Interview: 0,
  Selected: 0,
  Rejected: 0,
})

const statusTabs = computed(() => [
  { label: 'All', value: 'all', count: statusCounts.value.total || 0 },
  {
    label: 'Applied',
    value: 'Applied',
    count: statusCounts.value.Applied || 0,
  },
  {
    label: 'Shortlisted',
    value: 'Shortlisted',
    count: statusCounts.value.Shortlisted || 0,
  },
  {
    label: 'Under Review',
    value: 'Under Review',
    count: statusCounts.value['Under Review'] || 0,
  },
  {
    label: 'Interview',
    value: 'Interview',
    count: statusCounts.value.Interview || 0,
  },
  {
    label: 'Selected',
    value: 'Selected',
    count: statusCounts.value.Selected || 0,
  },
  {
    label: 'Rejected',
    value: 'Rejected',
    count: statusCounts.value.Rejected || 0,
  },
])

let searchTimer = null
function debouncedSearch() {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    start.value = 0
    fetchApplications()
  }, 300)
}

function selectStatus(status) {
  selectedStatus.value = status
  start.value = 0
  fetchApplications()
}

function onFilterChange() {
  start.value = 0
  fetchApplications()
}

function prevPage() {
  if (start.value >= pageLength.value) {
    start.value -= pageLength.value
    fetchApplications()
  }
}

function nextPage() {
  if (start.value + pageLength.value < totalCount.value) {
    start.value += pageLength.value
    fetchApplications()
  }
}

function openApplication(id) {
  router.push({
    name: 'CandidateApplicationDetail',
    params: { applicationId: id },
  })
}

async function fetchApplications() {
  loading.value = true
  try {
    const res = await call(
      'crm.api.candidate_application.get_candidate_applications',
      {
        application_status: selectedStatus.value,
        search: searchQuery.value,
        start: start.value,
        page_length: pageLength.value,
        sort_by: 'submitted_on',
        sort_order: sortOrder.value,
      },
    )
    applications.value = res?.items || []
    totalCount.value = res?.total_count || 0
    if (res?.status_counts) {
      statusCounts.value = res.status_counts
    }
  } catch (err) {
    toast.error(__('Failed to load candidate applications'))
  } finally {
    loading.value = false
  }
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

onMounted(fetchApplications)
</script>
