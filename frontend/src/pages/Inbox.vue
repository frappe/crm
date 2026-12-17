<template>
  <div class="flex h-full overflow-hidden">
    <LayoutHeader>
      <template #left-header>
        <ViewBreadcrumbs routeName="Inbox" />
      </template>
      <template #right-header>
        <DropdownSheet
          align="end"
          :options="scopeOptions"
          :title="__('Whose inbox')"
        >
          <Button
            variant="ghost"
            class="min-w-0 !shrink [&>span]:truncate"
            :label="scopeLabel"
            iconRight="lucide-chevron-down"
          />
        </DropdownSheet>
        <DropdownSheet
          align="end"
          :options="channelOptions"
          :title="__('Channel')"
        >
          <Button
            v-if="filters.channel"
            variant="ghost"
            :label="channelLabels[filters.channel]"
            :iconLeft="channelIcon(filters.channel)"
          />
          <Button
            v-else
            variant="ghost"
            icon="lucide-list-filter"
            :tooltip="__('Filter by channel')"
          />
        </DropdownSheet>
      </template>
    </LayoutHeader>

    <!-- the list pane, under the app header; an empty list takes the whole
         width, with no pane beside it -->
    <div
      class="flex min-h-0 flex-col"
      :class="
        hasPane ? 'w-[400px] shrink-0 border-r border-outline-gray-1' : 'flex-1'
      "
    >
      <div ref="headerHost" class="shrink-0" />
      <Tabs>
        <!-- the record page tab bar's height and spacing (RecordTabBar) -->
        <TabList class="min-h-[45px] shrink-0 gap-7.5 px-5">
          <TabTrigger
            v-for="folder in folders"
            :key="folder.value"
            :value="folder.value"
            :route="folder.route"
            :iconLeft="folder.icon"
          >
            {{ folder.label }}
            <template v-if="folder.count" #suffix="{ active }">
              <span
                class="tabular-nums"
                :class="active ? 'text-ink-gray-7' : 'text-ink-gray-5'"
              >
                {{ folder.count }}
              </span>
            </template>
          </TabTrigger>
        </TabList>
      </Tabs>

      <ScrollArea
        ref="scrollArea"
        class="min-h-0 flex-1"
        viewportClass="[&>div]:flex [&>div]:min-h-full [&>div]:flex-col"
      >
        <ActionContextMenu v-if="rows.length" :groups="rowMenuGroups" ownsLinks>
          <div
            class="py-2"
            @pointerdown.capture="aim.onPointerdown"
            @contextmenu.capture="aim.onContextmenu"
          >
            <!-- the Leads list's row height and insets -->
            <List
              v-model:active="openName"
              class="px-3 list-row-px-2"
              :columns="LIST_COLUMNS"
              :rowHeight="40"
            >
              <ListRows v-slot="{ item }" :items="rows">
                <InboxRow
                  :row="item"
                  :route="{
                    ...inboxRoute({ item: item.name }),
                    replace: true,
                  }"
                  :folder="filters.folder"
                />
              </ListRows>
            </List>
          </div>
        </ActionContextMenu>
        <EmptyState
          v-else-if="items.error"
          inline
          centered
          icon="lucide-circle-alert"
          :title="__('Could not load the Inbox')"
          :description="items.error.messages?.[0] || items.error.message"
        />
        <EmptyState
          v-else-if="items.fetched"
          inline
          centered
          :icon="emptyState.icon"
          :title="emptyState.title"
          :description="emptyState.description"
        />
      </ScrollArea>
    </div>

    <template v-if="hasPane">
      <InboxPane
        v-if="openRow"
        :key="openRow.name"
        :item="openRow"
        @removed="onRemoved"
      />
      <EmptyState
        v-else
        inline
        centered
        class="flex-1"
        icon="lucide-mail-open"
        :title="__('No conversation open')"
        :description="__('Pick one from the list to read and reply.')"
      />
    </template>
  </div>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { useMenuAim } from '@/components/ContextMenu/recordMenu'
import DropdownSheet from '@/components/DropdownSheet.vue'
import InboxPane from '@/components/Inbox/InboxPane.vue'
import InboxRow from '@/components/Inbox/InboxRow.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { useAppHeaderHost } from '@/composables/appHeaderHost'
import { toSystemTime } from '@/composables/event'
import { useInboxActions } from '@/composables/inboxActions'
import { useInboxItems } from '@/composables/inboxItems'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { inboxStore } from '@/stores/inbox'
import { getSettings } from '@/stores/settings'
import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { copyToClipboard } from '@/utils'
import {
  CHANNELS,
  channelIcon,
  getInboxFilters,
  getSnoozeChoices,
  itemRoute,
} from '@/utils/inbox'
import { SHORTCUTS } from '@/utils/shortcuts'
import { useInfiniteScroll } from '@vueuse/core'
import { ScrollArea, TabList, TabTrigger, Tabs, usePageMeta } from 'frappe-ui'
import { List, ListRows } from 'frappe-ui/list'
import { computed, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const { brand } = getSettings()
const inbox = inboxStore()
const users = usersStore()
const { user: sessionUser } = sessionStore()

usePageMeta(() => ({ title: __('Inbox'), icon: brand.favicon }))

// the app header sits over the list only; the reading pane runs the full height
const headerHost = useTemplateRef('headerHost')
useAppHeaderHost(headerHost)

const filters = computed(() => getInboxFilters(route))
const { items, rows, hasMore, loadMore, setRead, removeRows, isOwn } =
  useInboxItems(filters)

// channel icon, record and message, time
const LIST_COLUMNS = ['1rem', 'minmax(0,1fr)', 'auto']

// the open item, in the path; opening one replaces the history entry, so Back
// leaves the Inbox instead of walking items; one not in the loaded rows leaves the pane empty
// the List tracks an active row only with v-model:active; the row's own link opens it
const openName = computed({
  get: () => route.params.item || null,
  set: () => {},
})
// a reply closes the item for everyone and the refresh drops its row: the
// pane keeps it until the user moves on
const lastOpen = shallowRef(null)
const openRow = computed(() => {
  const row = rows.value.find((row) => row.name === openName.value)
  if (row) return row
  return lastOpen.value?.name === openName.value ? lastOpen.value : null
})
watch(openRow, (row) => (lastOpen.value = row))
const hasPane = computed(() => rows.value.length > 0 || Boolean(openRow.value))

// opening the user's own unread item reads it
watch(openRow, (row) => row && setRead(row, true), { immediate: true })

// a done or snoozed item leaves the list, and the next record's row opens
// (in Everyone I can see, a teammate's row of the same record takes its place)
function onRemoved(name) {
  const removed = rows.value.find((row) => row.name === name)
  const index = rows.value.indexOf(removed)
  removeRows([name])
  lastOpen.value = null
  const isOther = (row) =>
    row.reference_doctype !== removed?.reference_doctype ||
    row.reference_name !== removed?.reference_name
  const next =
    rows.value.slice(Math.max(index, 0)).find(isOther) ||
    rows.value.slice(0, Math.max(index, 0)).findLast(isOther)
  router.replace(inboxRoute({ item: next?.name }))
}

// where the open row sits; it stays when a refresh drops that row (a reply),
// so J / K step on from its place instead of the top
let openIndex = -1
watch(
  [openName, rows],
  ([name], [oldName]) => {
    const index = rows.value.findIndex((row) => row.name === name)
    if (index >= 0 || name !== oldName) openIndex = index
  },
  { immediate: true },
)

// J / K open the next or previous row (with none open, the first) and keep it in view
async function openSibling(step) {
  const index = rows.value.findIndex((row) => row.name === openName.value)
  const next =
    index >= 0
      ? rows.value[index + step]
      : rows.value[openIndex < 0 ? 0 : openIndex - (step < 0 ? 1 : 0)]
  if (!next) return
  await router.replace(inboxRoute({ item: next.name }))
  scrollArea.value?.viewportElement
    ?.querySelector(`[data-item="${CSS.escape(next.name)}"]`)
    ?.scrollIntoView({ block: 'nearest' })
}
useShortcut({
  shortcut: SHORTCUTS.inboxNext,
  enabled: () => rows.value.length > 0,
  action: () => openSibling(1),
})
useShortcut({
  shortcut: SHORTCUTS.inboxPrevious,
  enabled: () => rows.value.length > 0,
  action: () => openSibling(-1),
})

const channelLabels = {
  Email: __('Email'),
  WhatsApp: __('WhatsApp'),
  Call: __('Missed call'),
}

// a folder or filter change keeps the others; with no item, none is open;
// another item opens on its own channel's tab, so the pane's tab is dropped
function inboxRoute({ folder = route.params.folder, item, ...query }) {
  const merged = { ...route.query, tab: null, ...query }
  for (const key of Object.keys(merged)) if (!merged[key]) delete merged[key]
  return {
    name: 'Inbox',
    params: { folder: folder || '', item: item || '' },
    query: merged,
  }
}

const folders = computed(() => {
  // counts are the session user's own, on every channel; another list has its own
  const { scope, channel } = filters.value
  const counts = scope === 'me' && !channel ? inbox.counts.data || {} : {}
  return [
    {
      value: 'inbox',
      label: __('Inbox'),
      icon: 'lucide-inbox',
      count: counts.inbox,
    },
    {
      value: 'snoozed',
      label: __('Snoozed'),
      icon: 'lucide-alarm-clock',
      count: counts.snoozed,
    },
    { value: 'done', label: __('Done'), icon: 'lucide-circle-check' },
  ].map((folder) => ({
    ...folder,
    route: inboxRoute({ folder: folder.value === 'inbox' ? '' : folder.value }),
  }))
})

const teammates = computed(() =>
  (users.crmUsers || [])
    .filter((user) => user.name !== sessionUser && user.enabled !== 0)
    .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
)

const scopeLabel = computed(() => {
  const { scope, user } = filters.value
  if (scope === 'user') return users.getUser(user).full_name || __('Teammate')
  return {
    me: __('Assigned to me'),
    unassigned: __('Unassigned'),
    all: __('Everyone I can see'),
  }[scope]
})

function scopeOption(label, scope, user = null) {
  const { scope: current, user: currentUser } = filters.value
  return {
    label,
    selected: scope === current && user === currentUser,
    onClick: () =>
      router.replace(inboxRoute({ scope: scope === 'me' ? '' : scope, user })),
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

const channelOptions = computed(() =>
  [null, ...CHANNELS].map((channel) => ({
    label: channel ? channelLabels[channel] : __('All channels'),
    icon: channel ? channelIcon(channel) : 'lucide-layers',
    selected: filters.value.channel === channel,
    onClick: () => router.replace(inboxRoute({ channel })),
  })),
)

const emptyState = computed(() => {
  const { folder, scope, channel } = filters.value
  if (folder === 'Snoozed')
    return {
      icon: 'lucide-alarm-clock',
      title: __('Nothing snoozed'),
      description: __('Snoozed items wait here until they come back.'),
    }
  if (folder === 'Done')
    return {
      icon: 'lucide-circle-check',
      title: __('Nothing done yet'),
      description: __('Items you mark done show up here.'),
    }
  if (channel || scope !== 'me')
    return {
      icon: 'lucide-inbox',
      title: __('All caught up'),
      description: __('Nothing needs a reply here.'),
    }
  return {
    icon: 'lucide-inbox',
    title: __('All caught up'),
    description: __(
      'New replies, WhatsApp messages and missed calls on your leads and deals show up here.',
    ),
  }
})

// right-click on a row: Done, Snooze and Assign to me where the user may,
// mark it read or unread, open its lead or deal, copy its link
const aim = useMenuAim((target) => {
  const name = target.closest?.('[data-item]')?.dataset.item
  return rows.value.find((row) => row.name === name) || null
})
// an action on the open row moves to the next one; on another row only drops it
const rowActions = useInboxActions((name) =>
  name === openName.value ? onRemoved(name) : removeRows([name]),
)
const rowMenuGroups = computed(() => {
  const row = aim.aimed.value
  if (!row) return []
  const href = () =>
    new URL(
      router.resolve(inboxRoute({ item: row.name })).href,
      window.location.origin,
    ).href
  const own = isOwn(row)
  return [
    { items: itemActions(row, own) },
    own && {
      items: [
        row.is_read
          ? {
              label: __('Mark as unread'),
              icon: 'lucide-mail',
              onClick: () => setRead(row, false),
            }
          : {
              label: __('Mark as read'),
              icon: 'lucide-mail-open',
              onClick: () => setRead(row, true),
            },
      ],
    },
    {
      items: [
        {
          label:
            row.reference_doctype === 'CRM Deal'
              ? __('Open the deal')
              : __('Open the lead'),
          icon: 'lucide-external-link',
          onClick: () => router.push(itemRoute(row)),
        },
        {
          label: __('Copy link'),
          icon: 'lucide-link',
          onClick: () => copyToClipboard(href()),
        },
      ],
    },
  ].filter(Boolean)
})

// Done on the user's own or an unassigned item not done yet, Snooze on their own, Assign to me on any other
function itemActions(row, own) {
  const unassigned = !row.user
  return [
    (own || unassigned) &&
      row.status !== 'Done' && {
        label: __('Done'),
        icon: 'lucide-check',
        onClick: () => rowActions.markDone(row),
      },
    own && {
      label: __('Snooze'),
      icon: 'lucide-alarm-clock',
      items: [
        ...getSnoozeChoices().map(({ label, until }) => ({
          label,
          icon: 'lucide-clock',
          onClick: () => rowActions.snooze(row, { until: toSystemTime(until) }),
        })),
        {
          label: __('Until they reply'),
          icon: 'lucide-reply',
          onClick: () => rowActions.snooze(row, { untilReply: true }),
        },
      ],
    },
    !own && {
      label: __('Assign to me'),
      icon: 'lucide-user-plus',
      onClick: () => rowActions.assignToMe(row),
    },
  ].filter(Boolean)
}

// the next page loads as the list nears its end
const scrollArea = ref(null)
useInfiniteScroll(
  computed(() => scrollArea.value?.viewportElement),
  loadMore,
  { distance: 200, canLoadMore: () => hasMore.value },
)
</script>
