<template>
  <InsightsDashboard v-if="isInsightsInstalled" />
  <div v-else class="flex flex-col h-full overflow-hidden">
    <LayoutHeader>
      <template #left-header>
        <ViewBreadcrumbs routeName="Dashboard" />
      </template>
      <template #right-header>
        <InstallInsightsButton v-if="!editing" />
        <Button
          v-if="!editing"
          :label="__('Refresh')"
          :iconLeft="LucideRefreshCcw"
          @click="dashboardItems.reload"
        />
        <Button
          v-if="!editing && isAdmin()"
          :label="__('Edit')"
          :iconLeft="LucidePenLine"
          @click="enableEditing"
        />
        <Button
          v-if="editing"
          :label="__('Chart')"
          iconLeft="lucide-plus"
          @click="showAddChartModal = true"
        />
        <Button
          v-if="editing && isAdmin()"
          :label="__('Reset to Default')"
          :iconLeft="LucideUndo2"
          @click="resetToDefault"
        />
        <Button v-if="editing" :label="__('Cancel')" @click="cancel" />
        <Button
          v-if="editing"
          variant="solid"
          :label="__('Save')"
          :disabled="!dirty"
          :loading="saveDashboard.loading"
          @click="save"
        />
      </template>
    </LayoutHeader>

    <div class="p-5 pb-2 flex items-center gap-4">
      <DropdownSheet
        v-if="!showDatePicker"
        :options="options"
        class="form-control"
        :title="__('Period')"
      >
        <Button
          :label="__(preset)"
          class="!w-full justify-start [&>span]:mr-auto [&>svg]:text-ink-gray-5"
          variant="outline"
          iconRight="lucide-chevron-down"
          iconLeft="lucide-calendar"
        />
      </DropdownSheet>
      <DateRangePicker
        v-else
        ref="datePickerRef"
        class="!w-48"
        :model-value="filters.period ? parseDateRange(filters.period) : []"
        variant="outline"
        :placeholder="__('Period')"
        :formatter="formatRange"
        @change="
          (v) =>
            updateFilter('period', v, () => {
              showDatePicker = false
              if (!v) {
                filters.period = getLastXDays()
                preset = 'Last 30 Days'
              } else {
                preset = formatter(v)
              }
            })
        "
      >
        <template #prefix>
          <LucideCalendar class="size-4 text-ink-gray-5 mr-2" />
        </template>
      </DateRangePicker>
      <Link
        v-if="isAdmin() || isManager()"
        class="form-control w-48"
        variant="outline"
        :value="filters.user"
        doctype="User"
        :filters="{
          name: ['in', pickableUsers],
          ignore_user_type: 1,
        }"
        :placeholder="__('Sales User')"
        :hideMe="true"
        @change="(v) => updateFilter('user', v)"
      >
        <template #prefix>
          <UserAvatar
            v-if="filters.user"
            class="mr-2"
            :user="filters.user"
            size="sm"
          />
        </template>
        <template #item-prefix="{ option }">
          <UserAvatar class="mr-2" :user="option.value" size="sm" />
        </template>
        <template #item-label="{ option }">
          <Tooltip :text="getUser(option.value).email || option.value">
            <div class="cursor-pointer text-ink-gray-9">
              {{ getUser(option.value).full_name }}
            </div>
          </Tooltip>
        </template>
      </Link>
    </div>

    <ScrollArea class="min-h-0 w-full flex-1">
      <DashboardGrid
        v-if="!dashboardItems.loading && dashboardItems.data"
        v-model="dashboardItems.data"
        class="pt-1"
        :editing="editing"
      />
    </ScrollArea>
  </div>
  <AddChartModal
    v-if="showAddChartModal"
    v-model="showAddChartModal"
    v-model:items="dashboardItems.data"
  />
</template>

<script setup lang="ts">
import AddChartModal from '@/components/Dashboard/AddChartModal.vue'
import LucideRefreshCcw from '~icons/lucide/refresh-ccw'
import LucideUndo2 from '~icons/lucide/undo-2'
import LucidePenLine from '~icons/lucide/pen-line'
import DashboardGrid from '@/components/Dashboard/DashboardGrid.vue'
import DropdownSheet from '@/components/DropdownSheet.vue'
import InsightsDashboard from '@/components/Dashboard/InsightsDashboard.vue'
import InstallInsightsButton from '@/components/Dashboard/InstallInsightsButton.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import Link from '@/components/Controls/Link.vue'
import { withoutEmpty } from '@/composables/homeWidget'
import { providePhonePickers } from '@/composables/phone'
import { usersStore } from '@/stores/users'
import { getSettings } from '@/stores/settings'
import { copy } from '@/utils'
import {
  getLastXDays,
  formatter,
  formatRange,
  parseDateRange,
} from '@/utils/dashboard'
import {
  usePageMeta,
  createResource,
  DateRangePicker,
  Tooltip,
  ScrollArea,
} from 'frappe-ui'
import { ref, reactive, computed, provide } from 'vue'

const isInsightsInstalled = Boolean(window.is_insights_installed)

// the Sales User picker opens as a sheet on a phone
providePhonePickers()

const { users, getUser, isManager, isAdmin } = usersStore()
const { brand } = getSettings()

const editing = ref(false)

const showDatePicker = ref(false)
const datePickerRef = ref(null)
const preset = ref('Last 30 Days')
const showAddChartModal = ref(false)

const filters = reactive({
  period: getLastXDays(),
  user: null,
})

// with the sales hierarchy on, a manager picks only from their own team
const dashboardUsers = createResource({
  url: 'crm.api.dashboard.ui.get_dashboard_users',
  method: 'GET',
  auto: true,
})

const pickableUsers = computed(() => {
  if (!dashboardUsers.fetched) return []
  return dashboardUsers.data ?? users.data.crmUsers?.map((u) => u.name) ?? []
})

const fromDate = computed(() => {
  return parseDateRange(filters.period)[0] || null
})

const toDate = computed(() => {
  return parseDateRange(filters.period)[1] || null
})

function updateFilter(key: string, value: unknown, callback?: () => void) {
  filters[key] = value
  callback?.()
  dashboardItems.reload()
}

const options = computed(() => [
  {
    group: 'Presets',
    hideLabel: true,
    options: [
      {
        label: __('Last 7 Days'),
        onClick: () => {
          preset.value = 'Last 7 Days'
          filters.period = getLastXDays(7)
          dashboardItems.reload()
        },
      },
      {
        label: __('Last 30 Days'),
        onClick: () => {
          preset.value = 'Last 30 Days'
          filters.period = getLastXDays(30)
          dashboardItems.reload()
        },
      },
      {
        label: __('Last 60 Days'),
        onClick: () => {
          preset.value = 'Last 60 Days'
          filters.period = getLastXDays(60)
          dashboardItems.reload()
        },
      },
      {
        label: __('Last 90 Days'),
        onClick: () => {
          preset.value = 'Last 90 Days'
          filters.period = getLastXDays(90)
          dashboardItems.reload()
        },
      },
    ],
  },
  {
    group: 'Custom',
    hideLabel: true,
    options: [
      {
        label: __('Custom Range'),
        onClick: () => {
          showDatePicker.value = true
          setTimeout(() => datePickerRef.value?.open(), 0)
          preset.value = 'Custom Range'
          filters.period = null // Reset period to allow custom date selection
        },
      },
    ],
  },
])

const dashboardItems = createResource({
  url: 'crm.api.dashboard.ui.get_dashboard',
  method: 'GET',
  makeParams() {
    return withoutEmpty({
      from_date: fromDate.value,
      to_date: toDate.value,
      user: filters.user,
    })
  },
  auto: !isInsightsInstalled,
})

const dirty = computed(() => {
  if (!editing.value) return false
  return JSON.stringify(dashboardItems.data) !== JSON.stringify(oldItems.value)
})

const oldItems = ref([])

provide('fromDate', fromDate)
provide('toDate', toDate)
provide('filters', filters)

function enableEditing() {
  editing.value = true
  oldItems.value = copy(dashboardItems.data)
}

function cancel() {
  editing.value = false
  dashboardItems.data = copy(oldItems.value)
}

const saveDashboard = createResource({
  url: 'frappe.client.set_value',
  method: 'POST',
  onSuccess: () => {
    dashboardItems.reload()
    editing.value = false
  },
})

function save() {
  const dashboardItemsCopy = copy(dashboardItems.data)

  dashboardItemsCopy.forEach((item: Record<string, unknown>) => {
    delete item.data
  })

  saveDashboard.submit({
    doctype: 'CRM Dashboard',
    name: 'Manager Dashboard',
    fieldname: 'layout',
    value: JSON.stringify(dashboardItemsCopy),
  })
}

function resetToDefault() {
  createResource({
    url: 'crm.api.dashboard.ui.reset_to_default',
    auto: true,
    onSuccess: () => {
      dashboardItems.reload()
      editing.value = false
    },
  })
}

usePageMeta(() => {
  return { title: __('CRM Dashboard'), icon: brand.favicon }
})
</script>
