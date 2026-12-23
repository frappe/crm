<template>
  <div
    class="flex overflow-hidden"
    :class="isPhone ? 'min-h-0 flex-1 flex-col' : 'h-full'"
  >
    <!-- on a phone an open item is its own screen, with its own header -->
    <InboxHeader v-if="!isPhoneItem" :filters="filters" :toRoute="inboxRoute" />

    <!-- the list pane, under the app header; it keeps its width when it is
         empty, so nothing in it moves; a phone keeps it (and its scroll) behind an open item -->
    <div
      v-show="!isPhoneItem"
      class="flex min-h-0 flex-col"
      :class="
        isPhone
          ? 'flex-1'
          : [
              'shrink-0 border-r border-outline-gray-1',
              isDetailsShown ? 'w-[360px]' : 'w-[400px]',
            ]
      "
    >
      <div ref="headerHost" class="shrink-0" />
      <!-- the path's folder picks the tab: matching the tabs' links against
           the route would select none while an item is open; no icons, so
           four tabs fit the list's width -->
      <Tabs :modelValue="filters.folder.toLowerCase()">
        <!-- the record page tab bar's height and spacing (RecordTabBar) -->
        <TabList class="min-h-[45px] shrink-0 gap-7.5 px-5">
          <TabTrigger
            v-for="folder in folders"
            :key="folder.value"
            :value="folder.value"
            :route="folder.route"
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

      <!-- a phone pulls the list down to refresh it -->
      <component
        :is="isPhone ? PullToRefresh : ScrollArea"
        ref="scrollArea"
        class="min-h-0 flex-1"
        v-bind="
          isPhone
            ? { onRefresh: () => refresh({ notify: true }) }
            : {
                viewportClass:
                  '[&>div]:flex [&>div]:min-h-full [&>div]:flex-col',
              }
        "
      >
        <ActionContextMenu v-if="rows.length" :groups="rowMenuGroups" ownsLinks>
          <div
            ref="rowsArea"
            class="w-full py-2"
            @pointerdown.capture="aim.onPointerdown"
            @contextmenu.capture="aim.onContextmenu"
          >
            <!-- the Leads list's row height and insets; a phone's Select
                 mode ticks rows instead of opening them -->
            <List
              v-model:active="openName"
              v-model:selection="selection"
              class="px-3 list-row-px-2"
              v-bind="INBOX_LIST"
              :selectable="selecting"
            >
              <ListRows v-slot="{ item }" :items="rows">
                <!-- a phone opens an item as a new screen, so Back returns to the list -->
                <InboxRow
                  :row="item"
                  :route="{
                    ...inboxRoute({ item: item.name }),
                    replace: !isPhone,
                  }"
                  :folder="filters.folder"
                  :holders="showsHolders ? getHolders(item) : []"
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
          v-else-if="isEmptyReady"
          inline
          :centered="isPhone"
          :width="isPhone ? 'md' : 'sm'"
          v-bind="emptyState"
        />
      </component>
      <PhoneSelectionBar
        v-if="selecting"
        v-model:selection="selection"
        :actions="selectionActions"
        :title="selectionTitle"
        :total="rows.length"
        @selectAll="selection = rows.map((row) => row.name)"
        @done="stopSelecting"
      />
    </div>

    <template v-if="!isPhone || isPhoneItem">
      <InboxUnmatchedPane
        v-if="openRow && isUnmatched(openRow)"
        :key="openRow.name"
        :item="openRow"
        @back="backToList"
      />
      <InboxPane
        v-else-if="openRow"
        :key="openRow.name"
        :item="openRow"
        @removed="onRemoved"
        @reassigned="onReassigned"
        @back="backToList"
      />
      <EmptyState
        v-else-if="isMissing"
        inline
        centered
        class="flex-1"
        icon="lucide-circle-alert"
        :title="__('Conversation not found')"
        :description="__('It was deleted, or you cannot see its lead or deal.')"
      />
      <InboxUpNext
        v-else-if="isUpNextShown"
        :upNext="upNext"
        :toRowRoute="
          (row) => ({ ...inboxRoute({ item: row.name }), replace: true })
        "
        :toListRoute="getListRoute"
        :getMenuGroups="getRowMenuGroups"
        @open="openFromUpNext"
      />
      <!-- the item in the path is still loading -->
      <div v-else class="flex-1" />
      <!-- after the pane's chain: the details panel narrows the list; none
           for an Unmatched sender -->
      <InboxDetailsPanel
        v-if="isDetailsShown"
        :key="`details-${openRow.name}`"
        :item="openRow"
      />
    </template>
    <InboxSnoozePicker v-model:open="showPicker" @snooze="snoozePickedRows" />
    <InboxLinkDialog />
    <template
      v-for="(dialog, index) in unmatched.leadDialogs.value"
      :key="index"
    >
      <component
        :is="dialog.component"
        v-if="dialog.show && dialog.component"
        v-model="dialog.show"
        v-bind="dialog.props"
        :defaults="dialog.defaults"
      />
    </template>
  </div>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import { useMenuAim } from '@/components/ContextMenu/recordMenu'
import InboxDetailsPanel from '@/components/Inbox/InboxDetailsPanel.vue'
import InboxHeader from '@/components/Inbox/InboxHeader.vue'
import InboxLinkDialog from '@/components/Inbox/InboxLinkDialog.vue'
import InboxPane from '@/components/Inbox/InboxPane.vue'
import InboxRow from '@/components/Inbox/InboxRow.vue'
import InboxSnoozePicker from '@/components/Inbox/InboxSnoozePicker.vue'
import InboxUnmatchedPane from '@/components/Inbox/InboxUnmatchedPane.vue'
import InboxUpNext from '@/components/Inbox/InboxUpNext.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import PhoneSelectionBar from '@/components/ListViews/phone/PhoneSelectionBar.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'
import { useAppHeaderHost } from '@/composables/appHeaderHost'
import { toSystemTime } from '@/composables/event'
import { useInboxActions } from '@/composables/inboxActions'
import { isInboxDetailsOpen, useSidebarFold } from '@/composables/inboxDetails'
import { isSettled, useInboxItems } from '@/composables/inboxItems'
import { provideUnmatchedActions } from '@/composables/inboxUnmatched'
import { useInboxUpNext } from '@/composables/inboxUpNext'
import { usePhoneSelection } from '@/composables/inboxSelection'
import { isPhone } from '@/composables/phone'
import { useHidePhoneBar } from '@/composables/phoneShell'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { inboxStore } from '@/stores/inbox'
import { getSettings } from '@/stores/settings'
import { copyToClipboard } from '@/utils'
import {
  INBOX_LIST,
  getInboxFilters,
  getRowTitle,
  getSnoozeChoices,
  isEmailSender,
  isUnmatched,
  itemRoute,
  recordKey,
} from '@/utils/inbox'
import { SHORTCUTS } from '@/utils/shortcuts'
import { useInfiniteScroll } from '@vueuse/core'
import { ScrollArea, TabList, TabTrigger, Tabs, usePageMeta } from 'frappe-ui'
import { List, ListRows } from 'frappe-ui/list'
import {
  computed,
  nextTick,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const { brand } = getSettings()
const inbox = inboxStore()

usePageMeta(() => ({ title: __('Inbox'), icon: brand.favicon }))

// the app header sits over the list only; the reading pane runs the full height
const headerHost = useTemplateRef('headerHost')
useAppHeaderHost(headerHost)

const filters = computed(() => getInboxFilters(route))
const {
  items,
  rows,
  hasMore,
  loadMore,
  refresh,
  setRead,
  removeRows,
  isOwn,
  getHolders,
  getItem,
} = useInboxItems(filters)
// a list of others' items says whose each one is
const showsHolders = computed(() =>
  ['all', 'user'].includes(filters.value.scope),
)

// the open item, in the path; opening one replaces the history entry, so Back
// leaves the Inbox instead of walking items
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

// an item in the path that the loaded rows lack (a shared link, an item further
// down, another folder's) loads on its own; a missing one says so
const missingName = ref(null)
// one that failed to load for another reason
const failedName = ref(null)
// an item this page just took out of the list, while the route moves on from it
let leavingName = null
watch(openName, (name) => name !== leavingName && (leavingName = null))
watch(
  () =>
    (items.value.fetched || items.value.error) &&
    !openRow.value &&
    openName.value,
  async (name) => {
    if (!name || name === leavingName) return
    let row = null
    try {
      row = await getItem(name)
    } catch (error) {
      // any other failure leaves the pane on Up next
      if (error.exc_type !== 'DoesNotExistError')
        return (failedName.value = name)
    }
    if (name !== openName.value || openRow.value) return
    if (row) lastOpen.value = row
    else missingName.value = name
  },
  { immediate: true },
)
const isMissing = computed(
  () => Boolean(openName.value) && missingName.value === openName.value,
)
// with nothing open, a computer's pane lists the conversations outside this list
const isUpNextShown = computed(
  () =>
    !isPhone.value &&
    !openRow.value &&
    !isMissing.value &&
    (!openName.value || failedName.value === openName.value),
)
const upNext = reactive(useInboxUpNext(filters, isUpNextShown))

// the row draws at once; a teammate may have taken the conversation since it
// was listed, so the pane then gets it as it is now
async function openFromUpNext(row) {
  lastOpen.value = row
  try {
    const fresh = await getItem(row.name)
    if (lastOpen.value !== row) return
    if (fresh.user !== row.user || fresh.status !== row.status)
      lastOpen.value = fresh
  } catch (error) {
    if (error.exc_type !== 'DoesNotExistError' || lastOpen.value !== row) return
    missingName.value = row.name
    lastOpen.value = null
  }
}
// the empty list's message and the pane beside it draw together: which
// message fits is known only once the pane has loaded
const isEmptyReady = computed(
  () => isSettled(items.value) && (!isUpNextShown.value || upNext.isReady),
)

// a computer shows the open lead's or deal's details beside it while the
// user keeps the panel open; the app sidebar folds for it on a narrow window
const isDetailsShown = computed(
  () =>
    isInboxDetailsOpen.value &&
    !isPhone.value &&
    Boolean(openRow.value) &&
    !isUnmatched(openRow.value),
)
useSidebarFold(isDetailsShown)

// a phone shows the open item in place of the list, with its own action bar
const isPhoneItem = computed(() => isPhone.value && Boolean(openRow.value))
useHidePhoneBar(() => isPhoneItem.value)

// opening the user's own unread item reads it
watch(openRow, (row) => row && setRead(row, true), { immediate: true })

// a done or snoozed item leaves the list, and the next record's row opens
// (in Everyone I can see, a teammate's row of the same record takes its place)
function onRemoved(name) {
  leavingName = name
  if (!isInList(name)) return leaveUnlisted(name)
  // a phone goes back to the list, where the next item waits
  if (isPhone.value) {
    removeRows([name])
    lastOpen.value = null
    return backToList()
  }
  const removed = rows.value.find((row) => row.name === name)
  const index = rows.value.indexOf(removed)
  removeRows([name])
  lastOpen.value = null
  const isOther = (row) => !removed || recordKey(row) !== recordKey(removed)
  const next =
    rows.value.slice(Math.max(index, 0)).find(isOther) ||
    rows.value.slice(0, Math.max(index, 0)).findLast(isOther)
  router.replace(inboxRoute({ item: next?.name }))
}

const isInList = (name) =>
  Boolean(items.value.data?.some((row) => row.name === name))

// one opened from Up next or a link goes back to Up next. This list takes no
// note of it, so it reloads when the update comes: an item assigned to the
// user or moved back to the Inbox is now one of its rows
function leaveUnlisted(name) {
  upNext.removeRows([name])
  lastOpen.value = null
  if (isPhone.value) return backToList()
  router.replace(inboxRoute({ item: '' }))
}

// a reassigned item moves on as a done one does; the update reaches only the
// old and new holders, so this list reloads itself to show the new one
function onReassigned(name) {
  onRemoved(name)
  refresh()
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
  scrollToRow(next.name)
}

function scrollToRow(name) {
  scrollArea.value?.viewportElement
    ?.querySelector(`[data-item="${CSS.escape(name)}"]`)
    ?.scrollIntoView({ block: 'nearest' })
}

// an item opened from its link: its row, once the list has it, comes into view
let hasScrolledToOpen = false
watch(
  rows,
  async (list) => {
    if (hasScrolledToOpen || !list.length) return
    hasScrolledToOpen = true
    await nextTick()
    if (openName.value) scrollToRow(openName.value)
  },
  { immediate: true },
)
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

// a folder or filter change keeps the others; with no item, none is open;
// another item opens on its own channel's tab, so the pane's tab and linked email are dropped
function inboxRoute({ folder = route.params.folder, item, ...query }) {
  const merged = { ...route.query, tab: null, email: null, ...query }
  for (const key of Object.keys(merged)) if (!merged[key]) delete merged[key]
  return {
    name: 'Inbox',
    params: { folder: folder || '', item: item || '' },
    query: merged,
  }
}

// a whole Up next list, as its tab or view would open it
const getListRoute = ({ folder, scope }) =>
  inboxRoute({
    folder: folder === 'Inbox' ? '' : folder.toLowerCase(),
    scope: scope === 'me' ? null : scope,
    user: null,
    channel: null,
    unread: null,
    view: null,
  })

// the phone's back arrow: back to the list it came from, else to the list in its place
function backToList() {
  const list = inboxRoute({ item: '' })
  if (window.history.state?.back === router.resolve(list).fullPath)
    return router.back()
  router.replace(list)
}

const folders = computed(() => {
  // counts are the session user's own, on every channel; another list has its
  // own. Read from the query: Unmatched ignores it, the other tabs keep it
  const { scope, channel, unread } = getInboxFilters({
    params: {},
    query: route.query,
  })
  const counts =
    scope === 'me' && !channel && !unread ? inbox.counts.data || {} : {}
  return [
    {
      value: 'inbox',
      label: __('Inbox'),
      count: counts.inbox,
    },
    {
      value: 'snoozed',
      label: __('Snoozed'),
      count: counts.snoozed,
    },
    { value: 'done', label: __('Done') },
    // the user's own senders on no lead or deal, whatever the list shows
    {
      value: 'unmatched',
      label: __('Unmatched'),
      count: inbox.counts.data?.unmatched,
    },
  ].map((folder) => ({
    ...folder,
    route: inboxRoute({ folder: folder.value === 'inbox' ? '' : folder.value }),
  }))
})

const clearFilters = {
  label: __('Clear filters'),
  icon: 'lucide-x',
  onClick: () => router.replace(inboxRoute({ channel: null, unread: null })),
}

const emptyState = computed(() => {
  const { folder, scope, channel, unread } = filters.value
  if (channel || unread)
    return {
      icon: 'lucide-list-filter',
      title: __('No matches'),
      description: __('No conversation here matches the filters.'),
      actions: [clearFilters],
    }
  if (folder === 'Snoozed')
    return {
      icon: 'lucide-alarm-clock',
      title: __('Nothing snoozed'),
      description: __('Snoozed items wait here until they come back.'),
    }
  if (folder === 'Unmatched')
    return {
      icon: 'lucide-mail-question-mark',
      title: __('No unmatched messages'),
      description: __(
        'Emails, WhatsApp messages and missed calls from people who are not in CRM show up here for 30 days.',
      ),
    }
  if (folder === 'Done')
    return {
      icon: 'lucide-circle-check',
      title: __('Nothing done yet'),
      description: __('Items you mark done show up here.'),
    }
  if (upNext.isNoneConnected && scope === 'me')
    return {
      icon: 'lucide-inbox',
      title: __('No conversations yet'),
      description: __(
        'Replies, WhatsApp messages and missed calls show up here.',
      ),
    }
  // a computer's list is too narrow for the long line
  if (scope !== 'me' || !isPhone.value)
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

// right-click on a row: Done, Snooze, Move back to Inbox and Assign to me where the user may,
// mark it read or unread, open its lead or deal, copy its link
const aim = useMenuAim((target) => {
  const name = target.closest?.('[data-item]')?.dataset.item
  return rows.value.find((row) => row.name === name) || null
})
// an action on the open row moves to the next one; on another row only drops it
function dropRow(name) {
  if (name === openName.value) return onRemoved(name)
  upNext.removeRows([name])
  if (isInList(name)) removeRows([name])
}
const rowActions = useInboxActions(dropRow)
const unmatched = provideUnmatchedActions(dropRow)
const rowMenuGroups = computed(() =>
  aim.aimed.value ? getRowMenuGroups(aim.aimed.value) : [],
)

function getRowMenuGroups(row) {
  const href = () =>
    new URL(
      router.resolve(inboxRoute({ item: row.name })).href,
      window.location.origin,
    ).href
  if (isUnmatched(row))
    return [
      { items: itemActions([row]) },
      readActions([row]),
      {
        items: [
          {
            label: isEmailSender(row)
              ? __('Copy email address')
              : __('Copy number'),
            icon: 'lucide-copy',
            onClick: () => copyToClipboard(row.sender),
          },
          {
            label: __('Copy link'),
            icon: 'lucide-link',
            onClick: () => copyToClipboard(href()),
          },
        ],
      },
    ].filter(Boolean)
  return [
    { items: itemActions([row]) },
    readActions([row]),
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
}

// Done on the user's own or unassigned items not done yet, Snooze on their
// own not done yet, Move back to Inbox on their own snoozed ones, Assign to me on one of anyone else's
function itemActions(picked) {
  if (picked.every(isUnmatched)) return unmatchedActions(picked)
  const own = picked.every(isOwn)
  const notDone = picked.every((row) => row.status !== 'Done')
  const canDone = notDone && picked.every((row) => isOwn(row) || !row.user)
  const canSnooze = own && notDone
  return [
    canDone && {
      label: __('Done'),
      icon: 'lucide-check',
      onClick: () => rowActions.markDone(picked),
    },
    canSnooze && {
      label: __('Snooze'),
      icon: 'lucide-alarm-clock',
      items: [
        ...getSnoozeChoices().map(({ label, until }) => ({
          label,
          icon: 'lucide-clock',
          onClick: () =>
            rowActions.snooze(picked, { until: toSystemTime(until) }),
        })),
        {
          label: __('Until they reply'),
          icon: 'lucide-reply',
          onClick: () => rowActions.snooze(picked, { untilReply: true }),
        },
        {
          label: __('Pick date and time'),
          icon: 'lucide-calendar',
          onClick: () => (pickerRows.value = picked),
        },
      ],
    },
    own &&
      picked.every((row) => row.status === 'Snoozed') && {
        label: __('Move back to Inbox'),
        icon: 'lucide-inbox',
        onClick: () => rowActions.unsnooze(picked),
      },
    picked.length === 1 &&
      !own && {
        label: __('Assign to me'),
        icon: 'lucide-user-plus',
        onClick: () => rowActions.assignToMe(picked[0]),
      },
  ].filter(Boolean)
}

// Link and Discard on Unmatched rows; Create lead on one
function unmatchedActions(picked) {
  return [
    {
      label: __('Link to lead or deal…'),
      icon: 'lucide-link',
      onClick: () => unmatched.openLink(picked),
    },
    picked.length === 1 && {
      label: __('Create lead…'),
      icon: 'lucide-plus',
      onClick: () => unmatched.createLead(picked[0]),
    },
    {
      label: __('Discard'),
      icon: 'lucide-x',
      onClick: () => unmatched.discard(picked),
    },
  ].filter(Boolean)
}

// the rows whose Snooze menu chose "Pick date and time", while the picker is open
const pickerRows = shallowRef(null)
const showPicker = computed({
  get: () => Boolean(pickerRows.value),
  set: (show) => show || (pickerRows.value = null),
})
function snoozePickedRows(choice) {
  const picked = pickerRows.value
  pickerRows.value = null
  if (picked) rowActions.snooze(picked, choice)
}

// the user's own items: Mark as read on unread ones, Mark as unread on read ones
function readActions(picked) {
  const own = picked.filter(isOwn)
  const items = [
    own.some((row) => row.is_read) && {
      label: __('Mark as unread'),
      icon: 'lucide-mail',
      onClick: () => setRead(own, false),
    },
    own.some((row) => !row.is_read) && {
      label: __('Mark as read'),
      icon: 'lucide-mail-open',
      onClick: () => setRead(own, true),
    },
  ].filter(Boolean)
  return items.length ? { items } : null
}

// a phone's long-press on a row starts Select with it picked
const { selecting, selection, stopSelecting } = usePhoneSelection(
  useTemplateRef('rowsArea'),
  rows,
  () => JSON.stringify(filters.value),
)

const selectedRows = computed(() =>
  rows.value.filter((row) => selection.value.includes(row.name)),
)
// one row: its own menu; several: what they all allow
const selectionActions = computed(() => {
  const picked = selectedRows.value
  if (picked.length === 1) return menuOptions(getRowMenuGroups(picked[0]))
  return menuOptions(
    [{ items: itemActions(picked) }, readActions(picked)].filter(Boolean),
  )
})
const selectionTitle = computed(() => {
  const [row, ...more] = selectedRows.value
  if (!row) return ''
  if (more.length) return __('{0} selected', [selectedRows.value.length])
  return getRowTitle(row)
})

// the next page loads as the list nears its end
const scrollArea = ref(null)
useInfiniteScroll(
  // ScrollArea's viewport, or the phone's PullToRefresh
  computed(() => scrollArea.value?.viewportElement ?? scrollArea.value?.$el),
  loadMore,
  { distance: 200, canLoadMore: () => hasMore.value },
)
</script>
