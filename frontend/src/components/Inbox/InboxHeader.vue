<!-- The Inbox's app header, over the list: "Inbox / <view> ▾", the view switcher as the Leads header draws it (scopes, saved views, Create View), and Filter, its menu the channels and Unread only, with the active filters' count. Beside a call pill, Filter drops its label. Unmatched has "Inbox" alone and no Filter. -->
<template>
  <LayoutHeader>
    <template #left-header>
      <!-- no view slot or model: Unmatched shows "Inbox" alone -->
      <ViewBreadcrumbs v-if="isUnmatched" routeName="Inbox" />
      <ViewBreadcrumbs
        v-else-if="!isPhone"
        v-model="views.controls"
        routeName="Inbox"
      />
      <!-- a phone's menus are bottom sheets: the views, then the open view's actions -->
      <ViewBreadcrumbs v-else routeName="Inbox">
        <DropdownSheet :options="phoneOptions" :title="__('Views')">
          <template #default="{ open }">
            <Button
              variant="ghost"
              class="min-w-0 !shrink !px-1 text-lg-medium text-nowrap [&>span]:truncate"
              :label="views.controls.currentView.label"
              :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
            />
          </template>
        </DropdownSheet>
      </ViewBreadcrumbs>
    </template>
    <template v-if="!isUnmatched" #right-header>
      <DropdownSheet align="end" :options="filterOptions" :title="__('Filter')">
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
  <ViewModal
    v-model="views.viewModal.show"
    v-model:view="views.viewModal.view"
    :doctype="INBOX_VIEW_DOCTYPE"
    :options="views.modalOptions"
    :namePlaceholder="__('WhatsApp unread')"
  />
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import ViewModal from '@/components/Modals/ViewModal.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { useInboxViews } from '@/composables/inboxViews'
import { isPhone } from '@/composables/phone'
import { CHANNELS, INBOX_VIEW_DOCTYPE, channelIcon } from '@/utils/inbox'
import { useElementSize } from '@vueuse/core'
import { Button } from 'frappe-ui'
import { computed, onMounted, reactive, shallowRef, toRef } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** The list's filters, as getInboxFilters reads them. */
  filters: { type: Object, required: true },
  /** The Inbox route with these query keys changed (Inbox's inboxRoute). */
  toRoute: { type: Function, required: true },
})

const router = useRouter()
const views = reactive(
  useInboxViews({ filters: toRef(props, 'filters'), toRoute: props.toRoute }),
)

// the header is narrower than this beside a call pill
const ROOMY_HEADER = 340
const appHeader = shallowRef(null)
onMounted(() => (appHeader.value = document.getElementById('app-header')))
const { width } = useElementSize(appHeader)
const isTight = computed(() => width.value > 0 && width.value < ROOMY_HEADER)

// Unmatched is the user's own on every channel: no view or filter to pick
const isUnmatched = computed(() => props.filters.folder === 'Unmatched')

const filterCount = computed(
  () => (props.filters.channel ? 1 : 0) + (props.filters.unread ? 1 : 0),
)

const go = (query) => router.replace(props.toRoute(query))

// on a phone the sheet lists the views; the open view's ⋯ is a submenu
const phoneOptions = computed(() => {
  const groups = views.controls.viewsDropdownOptions
  const open = groups
    .flatMap((group) => group.options)
    .find((option) => option.selected && option.name)
  if (!open) return groups
  const actions = views.controls
    .viewActions(open, () => {})
    .flatMap((group) => group.options)
  return [
    ...groups,
    {
      group: '',
      hideLabel: true,
      options: [
        {
          label: __('View actions'),
          icon: 'lucide-ellipsis',
          submenu: actions,
        },
      ],
    },
  ]
})

const channelLabels = {
  Email: __('Email'),
  WhatsApp: __('WhatsApp'),
  Call: __('Missed call'),
}

const filterOptions = computed(() => [
  {
    group: __('Channel'),
    hideLabel: true,
    options: [null, ...CHANNELS].map((channel) => ({
      label: channel ? channelLabels[channel] : __('All channels'),
      icon: channel ? channelIcon(channel) : 'lucide-layers',
      selected: props.filters.channel === channel,
      onClick: () => go({ channel }),
    })),
  },
  {
    group: __('Read state'),
    hideLabel: true,
    options: [
      {
        label: __('Unread only'),
        icon: 'lucide-mail',
        switch: true,
        switchValue: Boolean(props.filters.unread),
        onClick: () => go({ unread: props.filters.unread ? null : '1' }),
      },
    ],
  },
])
</script>
