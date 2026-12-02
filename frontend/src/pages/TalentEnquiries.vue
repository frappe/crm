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
            <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="8.5" cy="7" r="4" />
            <polyline points="17 11 19 13 23 9" />
          </svg>
        </div>
        <div>
          <h1
            class="text-xl font-bold tracking-tight text-gray-900 dark:text-ink-white"
          >
            {{ __('Talent Enquiries') }}
          </h1>
          <p class="text-xs text-gray-500 dark:text-ink-gray-4">
            {{
              __('Smrikaam Workforce – Request Talent Shortlist Submissions')
            }}
          </p>
        </div>
      </div>

      <button
        type="button"
        :disabled="loading"
        class="flex size-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 shadow-sm transition hover:bg-gray-50 dark:border-surface-gray-7 dark:bg-surface-gray-8 dark:text-ink-white dark:hover:bg-surface-gray-7 disabled:opacity-50"
        @click="fetchData"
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
    </header>

    <div class="space-y-6 p-6">
      <!-- Summary KPI Cards -->
      <div class="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div
          class="flex items-center gap-3.5 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div
            class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400"
          >
            <svg
              class="size-5.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <div>
            <div class="text-xs font-medium text-gray-500 dark:text-ink-gray-4">
              {{ __('Total Enquiries') }}
            </div>
            <div class="text-2xl font-bold text-gray-900 dark:text-ink-white">
              {{ metrics.total_enquiries }}
            </div>
          </div>
        </div>

        <div
          class="flex items-center gap-3.5 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div
            class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400"
          >
            <svg
              class="size-5.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <div>
            <div class="text-xs font-medium text-gray-500 dark:text-ink-gray-4">
              {{ __('New Enquiries') }}
            </div>
            <div class="text-2xl font-bold text-gray-900 dark:text-ink-white">
              {{ metrics.new_enquiries }}
            </div>
          </div>
        </div>

        <div
          class="flex items-center gap-3.5 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div
            class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400"
          >
            <svg
              class="size-5.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
          </div>
          <div>
            <div class="text-xs font-medium text-gray-500 dark:text-ink-gray-4">
              {{ __('In-Progress') }}
            </div>
            <div class="text-2xl font-bold text-gray-900 dark:text-ink-white">
              {{ metrics.in_progress_enquiries }}
            </div>
          </div>
        </div>

        <div
          class="flex items-center gap-3.5 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div
            class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400"
          >
            <svg
              class="size-5.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <div>
            <div class="text-xs font-medium text-gray-500 dark:text-ink-gray-4">
              {{ __('Completed / Closed') }}
            </div>
            <div class="text-2xl font-bold text-gray-900 dark:text-ink-white">
              {{ metrics.completed_enquiries }}
            </div>
          </div>
        </div>
      </div>

      <!-- Table Card -->
      <div
        class="rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
      >
        <!-- Filters & Search -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4 dark:border-surface-gray-7"
        >
          <div class="flex flex-wrap items-center gap-2">
            <select
              v-model="selectedStatus"
              class="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm focus:outline-none dark:border-surface-gray-6 dark:bg-surface-gray-9 dark:text-ink-white"
              @change="onFilterChange"
            >
              <option value="all">{{ __('All Statuses') }}</option>
              <option value="New">{{ __('New') }}</option>
              <option value="Confirmed">
                {{ __('In-Progress / Acknowledged') }}
              </option>
              <option value="Completed">{{ __('Completed') }}</option>
              <option value="Cancelled">{{ __('Cancelled') }}</option>
            </select>

            <select
              v-model="selectedSource"
              class="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm focus:outline-none dark:border-surface-gray-6 dark:bg-surface-gray-9 dark:text-ink-white"
              @change="onFilterChange"
            >
              <option value="all">{{ __('All Sources') }}</option>
              <option v-for="s in sources" :key="s.name" :value="s.name">
                {{ s.source_name }}
              </option>
            </select>

            <select
              v-model="sortOrder"
              class="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm focus:outline-none dark:border-surface-gray-6 dark:bg-surface-gray-9 dark:text-ink-white"
              @change="onFilterChange"
            >
              <option value="desc">{{ __('Newest First') }}</option>
              <option value="asc">{{ __('Oldest First') }}</option>
            </select>
          </div>

          <div class="flex items-center gap-2">
            <input
              v-model="searchQuery"
              type="text"
              :placeholder="__('Search contact, company, email, skills...')"
              class="w-64 rounded-xl border border-gray-200 bg-white px-3.5 py-1.5 text-xs text-gray-900 placeholder-gray-400 shadow-sm focus:outline-none dark:border-surface-gray-6 dark:bg-surface-gray-9 dark:text-ink-white"
              @input="onSearch"
            />
            <button
              type="button"
              class="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-sm hover:bg-gray-50 dark:border-surface-gray-6 dark:bg-surface-gray-9 dark:text-ink-white"
              @click="resetFilters"
            >
              {{ __('Reset') }}
            </button>
          </div>
        </div>

        <!-- Data Table -->
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead
              class="border-b border-gray-100 bg-gray-50/50 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:border-surface-gray-7 dark:bg-surface-gray-9"
            >
              <tr>
                <th class="px-4 py-3.5">{{ __('Contact Name') }}</th>
                <th class="px-3 py-3.5">{{ __('Company') }}</th>
                <th class="px-3 py-3.5">{{ __('Email') }}</th>
                <th class="px-3 py-3.5">{{ __('Phone') }}</th>
                <th class="px-3 py-3.5">{{ __('Hiring Requirement') }}</th>
                <th class="px-3 py-3.5">{{ __('Positions') }}</th>
                <th class="px-3 py-3.5">{{ __('Required Skills') }}</th>
                <th class="px-3 py-3.5">{{ __('Source Website') }}</th>
                <th class="px-3 py-3.5">{{ __('Submitted Date') }}</th>
                <th class="px-3 py-3.5">{{ __('Status') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 dark:divide-surface-gray-7">
              <tr
                v-for="item in enquiries"
                :key="item.name"
                class="cursor-pointer transition hover:bg-gray-50/60 dark:hover:bg-surface-gray-7/40"
                @click="openDetail(item.name)"
              >
                <td
                  class="px-4 py-3.5 font-semibold text-gray-900 dark:text-ink-white"
                >
                  <div>{{ item.customer_name }}</div>
                  <div class="font-mono text-[10px] font-normal text-gray-400">
                    {{ item.booking_reference || item.name }}
                  </div>
                </td>
                <td class="px-3 py-3.5 text-gray-700 dark:text-ink-gray-3">
                  {{ item.company_name || '—' }}
                </td>
                <td class="px-3 py-3.5 text-gray-700 dark:text-ink-gray-3">
                  {{ item.email }}
                </td>
                <td class="px-3 py-3.5 text-gray-700 dark:text-ink-gray-3">
                  {{ item.phone || '—' }}
                </td>
                <td
                  class="px-3 py-3.5 font-medium text-gray-900 dark:text-ink-white"
                >
                  {{
                    item.hiring_requirement || item.interested_service || '—'
                  }}
                </td>
                <td class="px-3 py-3.5 text-gray-700 dark:text-ink-gray-3">
                  {{ item.positions || '—' }}
                </td>
                <td
                  class="max-w-[200px] truncate px-3 py-3.5 text-gray-600 dark:text-ink-gray-4"
                >
                  {{ item.skills || '—' }}
                </td>
                <td class="px-3 py-3.5 text-gray-600 dark:text-ink-gray-4">
                  {{ item.source_website || item.source_name || '—' }}
                </td>
                <td class="px-3 py-3.5 text-gray-600 dark:text-ink-gray-4">
                  {{ formatDate(item.submitted_at || item.creation) }}
                </td>
                <td class="px-3 py-3.5">
                  <span
                    class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    :class="statusBadgeClass(item.booking_status)"
                  >
                    {{ displayStatus(item.booking_status) }}
                  </span>
                </td>
              </tr>
              <tr v-if="!enquiries.length">
                <td
                  colspan="10"
                  class="py-12 text-center text-xs text-gray-400"
                >
                  {{
                    __('No talent enquiries found matching current filters.')
                  }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Pagination -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 p-4 dark:border-surface-gray-7"
        >
          <div class="flex items-center gap-1.5">
            <button
              v-for="size in [20, 50, 100]"
              :key="size"
              type="button"
              class="rounded-lg px-2.5 py-1 text-xs font-semibold transition"
              :class="
                pageLength === size
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  : 'text-gray-500 hover:bg-gray-100 dark:text-ink-gray-4'
              "
              @click="changePageSize(size)"
            >
              {{ size }}
            </button>
          </div>
          <div
            class="flex items-center gap-3 text-xs text-gray-500 dark:text-ink-gray-4"
          >
            <span>{{
              __('Showing {0} of {1}', [enquiries.length, totalCount])
            }}</span>
            <button
              v-if="enquiries.length < totalCount"
              type="button"
              class="font-semibold text-amber-700 hover:underline dark:text-amber-400"
              @click="loadMore"
            >
              {{ __('Load More') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { call, toast } from 'frappe-ui'

const router = useRouter()

const loading = ref(false)
const enquiries = ref([])
const sources = ref([])
const totalCount = ref(0)
const pageLength = ref(20)
const selectedStatus = ref('all')
const selectedSource = ref('all')
const sortOrder = ref('desc')
const searchQuery = ref('')

const metrics = reactive({
  total_enquiries: 0,
  new_enquiries: 0,
  in_progress_enquiries: 0,
  completed_enquiries: 0,
})

let searchDebounce = null
function onSearch() {
  clearTimeout(searchDebounce)
  searchDebounce = setTimeout(() => {
    fetchEnquiries()
  }, 300)
}

function onFilterChange() {
  fetchEnquiries()
}

function resetFilters() {
  selectedStatus.value = 'all'
  selectedSource.value = 'all'
  sortOrder.value = 'desc'
  searchQuery.value = ''
  fetchEnquiries()
}

function changePageSize(size) {
  pageLength.value = size
  fetchEnquiries()
}

function openDetail(id) {
  router.push({ name: 'TalentEnquiryDetail', params: { enquiryId: id } })
}

async function fetchData() {
  loading.value = true
  try {
    await Promise.all([fetchSummary(), fetchEnquiries()])
  } finally {
    loading.value = false
  }
}

async function fetchSummary() {
  try {
    const res = await call('crm.api.booking_hub.get_talent_enquiries_summary')
    if (res?.metrics) {
      metrics.total_enquiries = res.metrics.total_enquiries || 0
      metrics.new_enquiries = res.metrics.new_enquiries || 0
      metrics.in_progress_enquiries = res.metrics.in_progress_enquiries || 0
      metrics.completed_enquiries = res.metrics.completed_enquiries || 0
      sources.value = res.sources || []
    }
  } catch (err) {
    toast.error(__('Failed to load talent enquiry metrics'))
  }
}

async function fetchEnquiries() {
  try {
    const res = await call('crm.api.booking_hub.get_talent_enquiries', {
      source_id: selectedSource.value,
      booking_status: selectedStatus.value,
      search: searchQuery.value,
      start: 0,
      page_length: pageLength.value,
      sort_by: 'creation',
      sort_order: sortOrder.value,
    })
    enquiries.value = res?.items || []
    totalCount.value = res?.total_count || 0
  } catch (err) {
    toast.error(__('Failed to load talent enquiries'))
  }
}

async function loadMore() {
  try {
    const res = await call('crm.api.booking_hub.get_talent_enquiries', {
      source_id: selectedSource.value,
      booking_status: selectedStatus.value,
      search: searchQuery.value,
      start: enquiries.value.length,
      page_length: pageLength.value,
      sort_by: 'creation',
      sort_order: sortOrder.value,
    })
    if (res?.items) {
      enquiries.value = [...enquiries.value, ...res.items]
      totalCount.value = res.total_count || 0
    }
  } catch (err) {
    toast.error(__('Failed to load more enquiries'))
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

function displayStatus(status) {
  if (status === 'Confirmed') return 'In-Progress'
  return status || 'New'
}

function statusBadgeClass(status) {
  switch (status) {
    case 'New':
      return 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
    case 'Confirmed':
    case 'Upcoming':
    case 'Rescheduled':
      return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
    default:
      return 'bg-gray-100 text-gray-700'
  }
}

onMounted(fetchData)
</script>
