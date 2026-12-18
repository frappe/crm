<!-- The Inbox's app header, over the list: "Inbox / <whose inbox> ▾", the list's view switcher as the Leads header draws it, and Filter, its menu the channels, with the active filter's count. Beside a call pill, Filter drops its label. -->
<template>
  <LayoutHeader>
    <template #left-header>
      <ViewBreadcrumbs routeName="Inbox">
        <DropdownSheet :options="scopeOptions" :title="__('Whose inbox')">
          <template #default="{ open }">
            <Button
              variant="ghost"
              class="min-w-0 !shrink !px-1 text-lg-medium text-nowrap [&>span]:truncate"
              :label="scopeLabel"
              :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
            />
          </template>
        </DropdownSheet>
      </ViewBreadcrumbs>
    </template>
    <template #right-header>
      <DropdownSheet
        align="end"
        :options="channelOptions"
        :title="__('Channel')"
      >
        <Button
          v-if="isTight && !filterCount"
          icon="lucide-list-filter"
          :label="__('Filter')"
          :tooltip="__('Filter')"
        />
        <!-- beside a call pill, the count stands in for the label -->
        <Button
          v-else-if="isTight"
          iconLeft="lucide-list-filter"
          :label="String(filterCount)"
          :aria-label="__('Filter')"
          :tooltip="__('Filter')"
        />
        <Button v-else iconLeft="lucide-list-filter" :label="__('Filter')">
          <template v-if="filterCount" #suffix>
            <span
              class="flex size-5 items-center justify-center rounded-[5px] bg-surface-base pt-px text-xs-medium text-ink-gray-8 shadow-sm"
            >
              {{ filterCount }}
            </span>
          </template>
        </Button>
      </DropdownSheet>
    </template>
  </LayoutHeader>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { CHANNELS, channelIcon } from '@/utils/inbox'
import { useElementSize } from '@vueuse/core'
import { Button } from 'frappe-ui'
import { computed, onMounted, shallowRef } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** The list's filters, as getInboxFilters reads them. */
  filters: { type: Object, required: true },
  /** The Inbox route with these query keys changed (Inbox's inboxRoute). */
  toRoute: { type: Function, required: true },
})

const router = useRouter()
const users = usersStore()
const { user: sessionUser } = sessionStore()

// the header is narrower than this beside a call pill
const ROOMY_HEADER = 340
const appHeader = shallowRef(null)
onMounted(() => (appHeader.value = document.getElementById('app-header')))
const { width } = useElementSize(appHeader)
const isTight = computed(() => width.value > 0 && width.value < ROOMY_HEADER)

const filterCount = computed(() => (props.filters.channel ? 1 : 0))

const go = (query) => router.replace(props.toRoute(query))

const teammates = computed(() =>
  (users.crmUsers || [])
    .filter((user) => user.name !== sessionUser && user.enabled !== 0)
    .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
)

const scopeLabel = computed(() => {
  const { scope, user } = props.filters
  if (scope === 'user') return users.getUser(user).full_name || __('Teammate')
  return {
    me: __('Assigned to me'),
    unassigned: __('Unassigned'),
    all: __('Everyone I can see'),
  }[scope]
})

function scopeOption(label, scope, user = null) {
  const { scope: current, user: currentUser } = props.filters
  return {
    label,
    selected: scope === current && user === currentUser,
    onClick: () => go({ scope: scope === 'me' ? '' : scope, user }),
  }
}

const scopeOptions = computed(() =>
  [
    {
      group: '',
      hideLabel: true,
      options: [
        scopeOption(__('Assigned to me'), 'me'),
        scopeOption(__('Unassigned'), 'unassigned'),
        scopeOption(__('Everyone I can see'), 'all'),
      ],
    },
    teammatesGroup.value,
  ].filter(Boolean),
)

// a short team is listed in the menu; a longer one in a submenu, so the menu fits
const MENU_TEAMMATES = 8
const teammatesGroup = computed(() => {
  const options = teammates.value.map((t) =>
    scopeOption(t.full_name, 'user', t.name),
  )
  if (!options.length) return null
  if (options.length <= MENU_TEAMMATES)
    return { group: __('Teammates'), options }
  const label = __('Teammates')
  return {
    group: label,
    hideLabel: true,
    options: [{ label, icon: 'lucide-users', submenu: options }],
  }
})

const channelLabels = {
  Email: __('Email'),
  WhatsApp: __('WhatsApp'),
  Call: __('Missed call'),
}

const channelOptions = computed(() =>
  [null, ...CHANNELS].map((channel) => ({
    label: channel ? channelLabels[channel] : __('All channels'),
    icon: channel ? channelIcon(channel) : 'lucide-layers',
    selected: props.filters.channel === channel,
    onClick: () => go({ channel }),
  })),
)
</script>
