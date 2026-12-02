<template>
  <div
    class="flex h-full flex-col overflow-y-auto bg-surface-white dark:bg-surface-gray-9"
  >
    <!-- Header -->
    <header
      class="flex items-center justify-between border-b border-outline-gray-2 px-6 py-4 dark:border-outline-gray-7"
    >
      <div class="flex items-center gap-3">
        <router-link
          to="/talent-enquiries"
          class="flex size-8 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 dark:border-surface-gray-7 dark:text-ink-gray-3 dark:hover:bg-surface-gray-8"
        >
          ←
        </router-link>
        <div>
          <h1 class="text-lg font-bold text-ink-gray-9 dark:text-ink-white">
            {{ __('Talent Enquiry Details') }}
          </h1>
          <p class="font-mono text-xs text-ink-gray-5">
            {{ enquiryId }}
          </p>
        </div>
      </div>
    </header>

    <div class="p-6">
      <div v-if="loading" class="flex h-64 items-center justify-center">
        <svg
          class="size-8 animate-spin text-amber-600"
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

      <div v-else-if="enquiry" class="mx-auto max-w-3xl space-y-6">
        <!-- Top Card & Actions -->
        <div
          class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div
            class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4 dark:border-surface-gray-7"
          >
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-xl font-bold text-gray-900 dark:text-ink-white">
                  {{ enquiry.customer_name }}
                </h2>
                <span
                  class="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/60 dark:text-amber-300"
                >
                  {{ enquiry.source_name || 'Smrikaam Workforce' }}
                </span>
                <span
                  class="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                >
                  {{ __('Talent Shortlist Enquiry') }}
                </span>
              </div>
              <div class="mt-1 text-xs text-gray-500">
                {{ enquiry.name }}
                <span v-if="enquiry.company_name"
                  >• {{ enquiry.company_name }}</span
                >
              </div>
            </div>

            <span
              class="rounded-full px-3 py-1 text-xs font-semibold"
              :class="statusBadgeClass(enquiry.booking_status)"
            >
              {{ displayStatus(enquiry.booking_status) }}
            </span>
          </div>

          <div class="mt-4 flex flex-wrap items-center gap-2">
            <button
              v-if="enquiry.booking_status !== 'Confirmed'"
              type="button"
              class="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              @click="changeStatus('Confirmed')"
            >
              ✓ {{ __('Mark In-Progress / Acknowledge') }}
            </button>
            <button
              v-if="enquiry.booking_status !== 'Completed'"
              type="button"
              class="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              @click="changeStatus('Completed')"
            >
              ★ {{ __('Mark Completed') }}
            </button>
            <button
              v-if="enquiry.booking_status !== 'Cancelled'"
              type="button"
              class="rounded-lg bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              @click="changeStatus('Cancelled')"
            >
              ✕ {{ __('Close / Cancel') }}
            </button>
            <button
              type="button"
              class="rounded-lg border border-gray-200 px-3.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-surface-gray-6 dark:text-ink-gray-3"
              @click="promptAssign"
            >
              👤
              {{
                enquiry.assigned_to
                  ? __('Assigned: ') + enquiry.assigned_to
                  : __('Assign Follow-up')
              }}
            </button>
          </div>
        </div>

        <!-- Client & Requirement Information -->
        <div
          class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <h3
            class="mb-4 text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-ink-gray-4"
          >
            {{ __('Enquiry & Requirement Details') }}
          </h3>
          <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Contact Name') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ enquiry.customer_name }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Company') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ enquiry.company_name || '—' }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Email') }}
              </dt>
              <dd class="mt-1 text-sm font-semibold text-blue-600">
                <a :href="'mailto:' + enquiry.email" class="hover:underline">{{
                  enquiry.email
                }}</a>
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Phone') }}
              </dt>
              <dd class="mt-1 text-sm font-semibold text-blue-600">
                <a :href="'tel:' + enquiry.phone" class="hover:underline">{{
                  enquiry.phone || '—'
                }}</a>
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Hiring Requirement') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{
                  enquiry.hiring_requirement ||
                  enquiry.interested_service ||
                  '—'
                }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Number of Positions') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ enquiry.positions || '—' }}
              </dd>
            </div>
            <div class="sm:col-span-2">
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Required Skills') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ enquiry.skills || '—' }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Source Website') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ enquiry.source_website || '—' }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium text-gray-500">
                {{ __('Submitted Date') }}
              </dt>
              <dd
                class="mt-1 text-sm font-semibold text-gray-900 dark:text-ink-white"
              >
                {{ formatDate(enquiry.submitted_at || enquiry.creation) }}
              </dd>
            </div>
          </dl>

          <div
            v-if="enquiry.message"
            class="mt-5 border-t border-gray-100 pt-4 dark:border-surface-gray-7"
          >
            <dt class="text-xs font-medium text-gray-500">
              {{ __('Role Brief / Message') }}
            </dt>
            <dd
              class="mt-1.5 whitespace-pre-wrap rounded-xl bg-gray-50 p-3.5 text-sm text-gray-800 dark:bg-surface-gray-9 dark:text-ink-gray-2"
            >
              {{ enquiry.message }}
            </dd>
          </div>
        </div>

        <!-- Follow-up Notes -->
        <div
          class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <div class="mb-2 flex items-center justify-between">
            <h3 class="text-sm font-bold text-gray-900 dark:text-ink-white">
              {{ __('Follow-up & Internal Notes') }}
            </h3>
            <button
              type="button"
              class="rounded-lg bg-gray-900 px-3 py-1 text-xs font-semibold text-white hover:bg-black"
              @click="saveInternalNote"
            >
              {{ __('Save Note') }}
            </button>
          </div>
          <textarea
            v-model="newNote"
            rows="2"
            :placeholder="__('Add follow-up note...')"
            class="w-full rounded-xl border border-gray-200 p-2.5 text-xs text-gray-900 dark:border-surface-gray-6 dark:bg-surface-gray-9 dark:text-ink-white"
          ></textarea>
          <div v-if="enquiry.internal_notes" class="mt-3">
            <pre
              class="whitespace-pre-wrap rounded-lg bg-gray-50 p-3 font-mono text-[11px] text-gray-700 dark:bg-surface-gray-9 dark:text-ink-gray-3"
              >{{ enquiry.internal_notes }}</pre
            >
          </div>
        </div>

        <!-- Activity History -->
        <div
          class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-surface-gray-7 dark:bg-surface-gray-8"
        >
          <h3 class="mb-4 text-sm font-bold text-gray-900 dark:text-ink-white">
            {{ __('Activity History') }} ({{ activities.length }})
          </h3>
          <div v-if="activities.length" class="space-y-3">
            <div
              v-for="act in activities"
              :key="act.name"
              class="flex items-start gap-3 rounded-xl border border-gray-100 bg-gray-50/50 p-3 dark:border-surface-gray-7 dark:bg-surface-gray-9"
            >
              <div
                class="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-amber-50 text-[10px] text-amber-600"
              >
                ●
              </div>
              <div class="flex-1">
                <div
                  class="flex items-center justify-between text-xs font-semibold text-gray-900 dark:text-ink-white"
                >
                  <span>{{ act.subject }}</span>
                  <span class="text-[10px] text-gray-400">{{
                    act.timestamp
                  }}</span>
                </div>
                <div
                  v-if="act.details"
                  class="mt-0.5 text-xs text-gray-600 dark:text-ink-gray-4"
                >
                  {{ act.details }}
                </div>
                <div class="text-[10px] text-gray-400">
                  {{ __('By:') }} {{ act.by_user || 'System' }}
                </div>
              </div>
            </div>
          </div>
          <div v-else class="text-xs text-gray-400">
            {{ __('No activity recorded yet.') }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { call, toast } from 'frappe-ui'

const route = useRoute()
const props = defineProps({
  enquiryId: {
    type: String,
    default: '',
  },
})

const enquiryId = ref(props.enquiryId || route.params.enquiryId || '')
const loading = ref(false)
const enquiry = ref(null)
const activities = ref([])
const newNote = ref('')

async function loadEnquiry() {
  loading.value = true
  try {
    const res = await call('crm.api.booking_hub.get_booking_detail', {
      booking_reference: enquiryId.value,
    })
    if (res?.booking) {
      enquiry.value = res.booking
      activities.value = res.activities || []
    }
  } catch (err) {
    toast.error(__('Failed to load talent enquiry'))
  } finally {
    loading.value = false
  }
}

async function changeStatus(status) {
  try {
    await call('crm.api.booking_hub.update_booking_status', {
      booking_reference: enquiry.value.name,
      status,
    })
    toast.success(__('Enquiry status updated'))
    loadEnquiry()
  } catch (err) {
    toast.error(__('Failed to update enquiry status'))
  }
}

async function saveInternalNote() {
  if (!newNote.value?.trim()) return
  try {
    await call('crm.api.booking_hub.add_booking_note', {
      booking_reference: enquiry.value.name,
      note: newNote.value.trim(),
    })
    newNote.value = ''
    toast.success(__('Note saved'))
    loadEnquiry()
  } catch (err) {
    toast.error(__('Failed to save note'))
  }
}

async function promptAssign() {
  const email = prompt('Enter user email:', enquiry.value?.assigned_to || '')
  if (email !== null) {
    try {
      await call('crm.api.booking_hub.assign_booking', {
        booking_reference: enquiry.value.name,
        assigned_to: email.trim(),
      })
      toast.success(__('Follow-up user updated'))
      loadEnquiry()
    } catch (err) {
      toast.error(__('Failed to assign follow-up'))
    }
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
      return 'bg-sky-50 text-sky-700'
    case 'Confirmed':
    case 'Upcoming':
    case 'Rescheduled':
      return 'bg-indigo-50 text-indigo-700'
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700'
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700'
    default:
      return 'bg-gray-100 text-gray-700'
  }
}

onMounted(() => {
  if (enquiryId.value) loadEnquiry()
})
</script>
