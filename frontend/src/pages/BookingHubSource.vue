<template>
  <div
    class="flex h-full flex-col overflow-y-auto bg-surface-white dark:bg-surface-gray-9"
  >
    <!-- Header -->
    <header
      class="flex flex-wrap items-center justify-between gap-3 border-b border-outline-gray-2 px-6 py-4 dark:border-outline-gray-7"
    >
      <div class="flex items-center gap-3">
        <router-link
          to="/booking-hub"
          class="flex size-9 items-center justify-center rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100 dark:border-surface-gray-7 dark:text-ink-gray-3 dark:hover:bg-surface-gray-8"
        >
          ←
        </router-link>
        <div>
          <div class="flex items-center gap-2.5">
            <h1 class="text-lg font-bold text-ink-gray-9 dark:text-ink-white">
              {{ source ? source.source_name : sourceId }}
            </h1>
            <span
              v-if="source"
              class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
              :class="statusBadgeClass(source.connection_status)"
            >
              <span
                class="size-1.5 rounded-full"
                :class="statusDotClass(source.connection_status)"
              ></span>
              {{ source.connection_status }}
            </span>
          </div>
          <p class="text-xs text-ink-gray-5">
            {{ source ? '@' + source.domain : sourceId }} •
            {{ source?.website_type || 'Website Source' }}
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="button"
          class="flex size-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 shadow-sm hover:bg-gray-50 dark:border-surface-gray-7 dark:bg-surface-gray-8 dark:text-ink-white"
          @click="fetchData"
        >
          <svg
            class="size-4"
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

    <div class="space-y-6 p-6">
      <!-- Top Source Metric Cards -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div
          class="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div class="text-xs font-semibold text-gray-500">
            {{
              workflowType === 'talent_enquiry'
                ? __('Total Enquiries')
                : workflowType === 'candidate_application'
                  ? __('Total Applications')
                  : __('Total Bookings')
            }}
          </div>
          <div
            class="mt-1 text-2xl font-bold text-gray-900 dark:text-ink-white"
          >
            {{ source?.total_bookings ?? bookingsTotal }}
          </div>
        </div>
        <div
          class="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div class="text-xs font-semibold text-gray-500">
            {{
              workflowType === 'talent_enquiry'
                ? __('New Enquiries')
                : workflowType === 'candidate_application'
                  ? __('New Applications')
                  : __('New Bookings')
            }}
          </div>
          <div class="mt-1 text-2xl font-bold text-emerald-600">
            {{ source?.new_bookings ?? 0 }}
          </div>
        </div>
        <div
          class="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div class="text-xs font-semibold text-gray-500">
            {{ __('Domain') }}
          </div>
          <div
            class="mt-1 truncate font-mono text-xs text-gray-700 dark:text-ink-gray-3"
          >
            {{ source?.domain || '—' }}
          </div>
        </div>
        <div
          class="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div class="text-xs font-semibold text-gray-500">
            {{ __('Workflow') }}
          </div>
          <div
            class="mt-1 text-xs font-medium text-gray-700 dark:text-ink-gray-3"
          >
            {{
              workflowType === 'talent_enquiry'
                ? __('Request Talent Shortlist')
                : workflowType === 'candidate_application'
                  ? __('Careers Resume Applications')
                  : __('Book a Call Appointments')
            }}
          </div>
        </div>
      </div>

      <!-- Records Table Section -->
      <div
        class="rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
      >
        <!-- Controls Bar -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4 dark:border-surface-gray-7"
        >
          <div class="text-base font-bold text-gray-900 dark:text-ink-white">
            {{
              workflowType === 'talent_enquiry'
                ? __('Talent Shortlist Enquiries')
                : workflowType === 'candidate_application'
                  ? __('Candidate Applications')
                  : __('Bookings')
            }}
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <!-- Search -->
            <div class="relative flex items-center">
              <span class="absolute left-3 text-gray-400">
                <svg
                  class="size-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                v-model="searchQuery"
                type="text"
                :placeholder="
                  workflowType === 'candidate_application'
                    ? __('Search applicant name or email...')
                    : __('Search records...')
                "
                class="w-56 rounded-xl border border-gray-200 bg-gray-50/50 py-1.5 pl-9 pr-3 text-xs text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-surface-gray-6 dark:bg-surface-gray-9 dark:text-ink-white"
                @input="onSearch"
              />
            </div>

            <!-- Status Filter -->
            <select
              v-if="workflowType === 'candidate_application'"
              v-model="statusFilter"
              class="rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-1.5 text-xs font-medium text-gray-700 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-surface-gray-6 dark:bg-surface-gray-9 dark:text-ink-white"
              @change="fetchRecords"
            >
              <option value="all">{{ __('All Statuses') }}</option>
              <option value="Applied">{{ __('Applied') }}</option>
              <option value="Shortlisted">{{ __('Shortlisted') }}</option>
              <option value="Under Review">{{ __('Under Review') }}</option>
              <option value="Interview">{{ __('Interview') }}</option>
              <option value="Selected">{{ __('Selected') }}</option>
              <option value="Rejected">{{ __('Rejected') }}</option>
            </select>
            <select
              v-else
              v-model="statusFilter"
              class="rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-1.5 text-xs font-medium text-gray-700 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-surface-gray-6 dark:bg-surface-gray-9 dark:text-ink-white"
              @change="fetchRecords"
            >
              <option value="All">{{ __('All Statuses') }}</option>
              <option value="New">{{ __('New') }}</option>
              <option value="Upcoming">{{ __('Upcoming') }}</option>
              <option value="Confirmed">{{ __('Confirmed') }}</option>
              <option value="Completed">{{ __('Completed') }}</option>
              <option value="Cancelled">{{ __('Cancelled') }}</option>
              <option value="Rescheduled">{{ __('Rescheduled') }}</option>
            </select>
          </div>
        </div>

        <!-- Candidate Applications Table (Smrikaam Workforce Careers) -->
        <div
          v-if="workflowType === 'candidate_application'"
          class="overflow-x-auto"
        >
          <table class="w-full text-left text-xs">
            <thead
              class="border-b border-gray-100 bg-gray-50/50 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:border-surface-gray-7 dark:bg-surface-gray-9"
            >
              <tr>
                <th class="px-4 py-3">{{ __('APPLICANT NAME') }}</th>
                <th class="px-3 py-3">{{ __('EMAIL') }}</th>
                <th class="px-3 py-3">{{ __('PHONE') }}</th>
                <th class="px-3 py-3">{{ __('LOCATION') }}</th>
                <th class="px-3 py-3">{{ __('JOB FUNCTION') }}</th>
                <th class="px-3 py-3">{{ __('INDUSTRY') }}</th>
                <th class="px-3 py-3">{{ __('EXPERIENCE') }}</th>
                <th class="px-3 py-3">{{ __('SUBMITTED DATE') }}</th>
                <th class="px-3 py-3">{{ __('STATUS') }}</th>
                <th class="py-3 pl-3 pr-4 text-right">{{ __('ACTIONS') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 dark:divide-surface-gray-7">
              <tr
                v-for="app in applications"
                :key="app.name"
                class="cursor-pointer transition hover:bg-gray-50/60 dark:hover:bg-surface-gray-7/40"
                @click="openApplicationDetail(app.name)"
              >
                <td
                  class="px-4 py-3 font-semibold text-gray-900 dark:text-ink-white"
                >
                  <div>{{ app.applicant_name }}</div>
                  <div class="font-mono text-[10px] font-normal text-gray-400">
                    {{ app.name }}
                  </div>
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ app.email }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ app.phone }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ app.current_location }}
                </td>
                <td
                  class="px-3 py-3 font-medium text-gray-900 dark:text-ink-white"
                >
                  {{ app.preferred_job_function }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ app.preferred_industry }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ app.experience }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-4">
                  {{ formatDate(app.submitted_on || app.creation) }}
                </td>
                <td class="px-3 py-3">
                  <span
                    class="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    :class="statusBadgeClass(app.application_status)"
                  >
                    {{ app.application_status }}
                  </span>
                </td>
                <td class="py-3 pl-3 pr-4 text-right" @click.stop>
                  <div class="flex items-center justify-end gap-1.5">
                    <a
                      :href="resumeUrl(app.name, true)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="rounded-lg border border-gray-200 px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50 dark:border-surface-gray-6 dark:text-ink-gray-3"
                    >
                      {{ __('View Resume') }}
                    </a>
                    <a
                      :href="resumeUrl(app.name, false)"
                      class="rounded-lg bg-gray-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-black dark:bg-white dark:text-gray-900"
                    >
                      {{ __('Download') }}
                    </a>
                  </div>
                </td>
              </tr>
              <tr v-if="!applications.length">
                <td colspan="10" class="py-8 text-center text-xs text-gray-400">
                  {{ __('No candidate applications found.') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Talent Shortlist Enquiries Table (Smrikaam Workforce) -->
        <div
          v-else-if="workflowType === 'talent_enquiry'"
          class="overflow-x-auto"
        >
          <table class="w-full text-left text-xs">
            <thead
              class="border-b border-gray-100 bg-gray-50/50 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:border-surface-gray-7 dark:bg-surface-gray-9"
            >
              <tr>
                <th class="px-4 py-3">{{ __('CONTACT NAME') }}</th>
                <th class="px-3 py-3">{{ __('COMPANY') }}</th>
                <th class="px-3 py-3">{{ __('EMAIL') }}</th>
                <th class="px-3 py-3">{{ __('PHONE') }}</th>
                <th class="px-3 py-3">{{ __('HIRING REQUIREMENT') }}</th>
                <th class="px-3 py-3">{{ __('POSITIONS') }}</th>
                <th class="px-3 py-3">{{ __('SKILLS') }}</th>
                <th class="px-3 py-3">{{ __('SUBMITTED') }}</th>
                <th class="px-3 py-3">{{ __('STATUS') }}</th>
                <th class="py-3 pl-3 pr-4 text-right">{{ __('ACTIONS') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 dark:divide-surface-gray-7">
              <tr
                v-for="b in bookings"
                :key="b.name"
                class="cursor-pointer transition hover:bg-gray-50/60 dark:hover:bg-surface-gray-7/40"
                @click="openBookingDetail(b.name)"
              >
                <td
                  class="px-4 py-3 font-semibold text-gray-900 dark:text-ink-white"
                >
                  <div>{{ b.customer_name }}</div>
                  <div class="font-mono text-[10px] font-normal text-gray-400">
                    {{ b.booking_reference || b.name }}
                  </div>
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ b.company_name || '—' }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ b.email }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ b.phone || '—' }}
                </td>
                <td
                  class="px-3 py-3 font-medium text-gray-900 dark:text-ink-white"
                >
                  {{ b.hiring_requirement || b.interested_service || '—' }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ b.positions || '—' }}
                </td>
                <td
                  class="max-w-[180px] truncate px-3 py-3 text-gray-600 dark:text-ink-gray-4"
                >
                  {{ b.skills || '—' }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-4">
                  {{ formatDate(b.submitted_at || b.creation) }}
                </td>
                <td class="px-3 py-3">
                  <span
                    class="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    :class="statusBadgeClass(b.booking_status)"
                  >
                    {{ b.booking_status }}
                  </span>
                </td>
                <td class="py-3 pl-3 pr-4 text-right" @click.stop>
                  <button
                    type="button"
                    class="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-surface-gray-7"
                    @click="openBookingDetail(b.name)"
                  >
                    <svg
                      class="size-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </button>
                </td>
              </tr>
              <tr v-if="!bookings.length">
                <td colspan="10" class="py-8 text-center text-xs text-gray-400">
                  {{
                    __(
                      'No talent shortlist enquiries found for this website source.',
                    )
                  }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Book a Call Table (Main Websites) -->
        <div v-else class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead
              class="border-b border-gray-100 bg-gray-50/50 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:border-surface-gray-7 dark:bg-surface-gray-9"
            >
              <tr>
                <th class="py-3 pl-4 pr-2">
                  <input type="checkbox" class="rounded border-gray-300" />
                </th>
                <th class="px-3 py-3">{{ __('CUSTOMER NAME') }}</th>
                <th class="px-3 py-3">{{ __('COMPANY') }}</th>
                <th class="px-3 py-3">{{ __('EMAIL') }}</th>
                <th class="px-3 py-3">{{ __('PHONE') }}</th>
                <th class="px-3 py-3">{{ __('APPOINTMENT DATE') }}</th>
                <th class="px-3 py-3">{{ __('TIME') }}</th>
                <th class="px-3 py-3">{{ __('STATUS') }}</th>
                <th class="py-3 pl-3 pr-4 text-right">{{ __('ACTIONS') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 dark:divide-surface-gray-7">
              <tr
                v-for="b in bookings"
                :key="b.name"
                class="transition hover:bg-gray-50/60 dark:hover:bg-surface-gray-7/40"
              >
                <td class="py-3 pl-4 pr-2">
                  <input type="checkbox" class="rounded border-gray-300" />
                </td>
                <td
                  class="px-3 py-3 font-semibold text-gray-900 dark:text-ink-white"
                >
                  {{ b.customer_name }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ b.company_name || '—' }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ b.email }}
                </td>
                <td class="px-3 py-3 text-gray-600 dark:text-ink-gray-3">
                  {{ b.phone || '—' }}
                </td>
                <td class="px-3 py-3 text-gray-700 dark:text-ink-gray-3">
                  {{ b.appointment_date || '—' }}
                </td>
                <td class="px-3 py-3 text-gray-700 dark:text-ink-gray-3">
                  {{ b.appointment_time || '—' }}
                </td>
                <td class="px-3 py-3">
                  <span
                    class="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    :class="statusBadgeClass(b.booking_status)"
                  >
                    {{ b.booking_status }}
                  </span>
                </td>
                <td class="py-3 pl-3 pr-4 text-right">
                  <button
                    type="button"
                    class="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-surface-gray-7"
                    @click="openBookingDetail(b.name)"
                  >
                    <svg
                      class="size-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </button>
                </td>
              </tr>
              <tr v-if="!bookings.length">
                <td colspan="9" class="py-8 text-center text-xs text-gray-400">
                  {{ __('No bookings found for this website source.') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Pagination -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 p-4 dark:border-surface-gray-7"
        >
          <div class="flex items-center gap-2">
            <button
              v-for="size in [20, 50, 100]"
              :key="size"
              type="button"
              class="rounded-lg px-2.5 py-1 text-xs font-semibold transition"
              :class="
                pageSize === size
                  ? 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300'
                  : 'text-gray-500 hover:bg-gray-100'
              "
              @click="changePageSize(size)"
            >
              {{ size }}
            </button>
          </div>

          <div class="text-xs text-gray-500">
            {{
              workflowType === 'candidate_application'
                ? applications.length + ' of ' + bookingsTotal
                : bookings.length + ' of ' + bookingsTotal
            }}
          </div>
        </div>
      </div>
    </div>

    <!-- Modals -->
    <BookingDetailModal
      v-model="showDetailModal"
      :bookingId="selectedBookingId"
      @updated="fetchData"
    />
  </div>
</template>

<script setup>
import { computed, ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { call } from 'frappe-ui'
import BookingDetailModal from '@/components/Modals/BookingDetailModal.vue'

const route = useRoute()
const router = useRouter()
const sourceId = ref(route.params.sourceId || '')

const source = ref(null)
const bookings = ref([])
const applications = ref([])
const bookingsTotal = ref(0)
const pageSize = ref(20)
const statusFilter = ref('All')
const searchQuery = ref('')
const showDetailModal = ref(false)
const selectedBookingId = ref('')

const workflowType = computed(() => {
  if (source.value?.source_workflow) return source.value.source_workflow
  if (sourceId.value === 'src_smrikaam_workforce') return 'talent_enquiry'
  if (sourceId.value === 'src_smrikaam_workforce_careers')
    return 'candidate_application'
  return 'book_a_call'
})

onMounted(() => {
  fetchData()
})

async function fetchData() {
  await fetchSource()
  if (
    workflowType.value === 'candidate_application' &&
    statusFilter.value === 'All'
  ) {
    statusFilter.value = 'all'
  }
  await fetchRecords()
}

async function fetchSource() {
  try {
    const res = await call('crm.api.booking_hub.get_booking_hub_summary')
    if (res && res.sources) {
      source.value =
        res.sources.find((s) => s.source_id === sourceId.value) || null
    }
  } catch (err) {
    console.error('Error fetching source:', err)
  }
}

async function fetchRecords() {
  if (workflowType.value === 'candidate_application') {
    try {
      const res = await call(
        'crm.api.candidate_application.get_candidate_applications',
        {
          application_status:
            statusFilter.value === 'All' ? 'all' : statusFilter.value,
          search: searchQuery.value,
          page_length: pageSize.value,
          start: 0,
        },
      )
      applications.value = res?.items || []
      bookingsTotal.value = res?.total_count || 0
    } catch (err) {
      console.error('Error fetching candidate applications:', err)
    }
    return
  }

  try {
    const res = await call('crm.api.booking_hub.get_bookings', {
      source_id: workflowType.value === 'talent_enquiry' ? '' : sourceId.value,
      booking_status: statusFilter.value === 'All' ? 'all' : statusFilter.value,
      submission_type:
        workflowType.value === 'talent_enquiry'
          ? 'Talent Shortlist Enquiry'
          : 'Book a Call',
      search: searchQuery.value,
      page_length: pageSize.value,
      start: 0,
    })
    if (res) {
      bookings.value = res.bookings || []
      bookingsTotal.value = res.total_count || 0
    }
  } catch (err) {
    console.error('Error fetching records:', err)
  }
}

let searchTimer = null
function onSearch() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    fetchRecords()
  }, 300)
}

function changePageSize(size) {
  pageSize.value = size
  fetchRecords()
}

function openBookingDetail(id) {
  selectedBookingId.value = id
  showDetailModal.value = true
}

function openApplicationDetail(id) {
  router.push({
    name: 'CandidateApplicationDetail',
    params: { applicationId: id },
  })
}

function resumeUrl(appId, inline) {
  return `/api/method/crm.api.candidate_application.download_resume?application_id=${encodeURIComponent(
    appId,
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
    case 'Connected':
    case 'Confirmed':
    case 'Selected':
      return 'bg-emerald-50 text-emerald-700'
    case 'New':
    case 'Applied':
      return 'bg-sky-50 text-sky-700'
    case 'Upcoming':
    case 'Interview':
      return 'bg-purple-50 text-purple-700'
    case 'Shortlisted':
      return 'bg-indigo-50 text-indigo-700'
    case 'Completed':
      return 'bg-green-100 text-green-800'
    case 'Cancelled':
    case 'Rejected':
    case 'Connection Failed':
      return 'bg-rose-50 text-rose-700'
    case 'Rescheduled':
    case 'Under Review':
      return 'bg-amber-50 text-amber-700'
    default:
      return 'bg-gray-100 text-gray-700'
  }
}

function statusDotClass(status) {
  switch (status) {
    case 'Connected':
      return 'bg-emerald-500'
    case 'Testing':
      return 'bg-blue-500'
    case 'Connection Failed':
      return 'bg-rose-500'
    default:
      return 'bg-amber-500'
  }
}
</script>
