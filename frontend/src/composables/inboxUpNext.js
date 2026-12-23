import { useInboxChannels } from '@/composables/inboxChannels'
import { isSettled, useInboxItems } from '@/composables/inboxItems'
import { sortBySnoozeEnd } from '@/utils/inbox'
import { useDocumentVisibility } from '@vueuse/core'
import { computed, effectScope, ref, shallowRef, watch } from 'vue'

const MAX_ROWS = 5

/**
 * What the Inbox's pane lists while no conversation is open: the unassigned
 * conversations and the user's own snoozed ones, but not the ones the list
 * beside it (`filters`) already shows. With neither, a manager gets the
 * channels, and anyone else a line on what each list is for. It loads and keeps itself fresh only while `isShown`.
 */
export function useInboxUpNext(filters, isShown) {
  const isListed = (folder, scope) =>
    filters.value.folder === folder &&
    [scope, 'all'].includes(filters.value.scope)

  const unassigned = useLazyItems(
    { folder: 'Inbox', scope: 'unassigned' },
    () => isShown.value && !isListed('Inbox', 'unassigned'),
  )
  const snoozed = useLazyItems(
    { folder: 'Snoozed', scope: 'me' },
    () => isShown.value && !isListed('Snoozed', 'me'),
  )
  const lists = [unassigned, snoozed]
  const shownLists = computed(() => lists.filter((list) => list.isActive.value))
  const areListsReady = computed(() =>
    shownLists.value.every((list) => isSettled(list.items.value)),
  )
  const isEmpty = computed(
    () =>
      areListsReady.value &&
      shownLists.value.every(
        (list) => !list.rows.value.length && !list.items.value.error,
      ),
  )

  const {
    channels,
    isReady: areChannelsReady,
    isNoneConnected,
  } = useInboxChannels(() => isShown.value && isEmpty.value)
  // the first draw waits for the channels; when the last row goes later, they
  // join what is shown instead of blanking it
  const hasDrawn = ref(false)
  const isReady = computed(
    () => areListsReady.value && (areChannelsReady.value || hasDrawn.value),
  )
  watch(isReady, (ready) => ready && (hasDrawn.value = true), {
    immediate: true,
  })

  // nothing to list and no channel to offer: say what will show up here
  const isExplained = computed(
    () => isEmpty.value && areChannelsReady.value && !channels.value.length,
  )

  const sections = computed(() =>
    [
      unassigned.isActive.value &&
        makeSection(unassigned, {
          key: 'unassigned',
          title: __('Unassigned'),
          empty: isExplained.value
            ? __(
                'Conversations without an owner show up here for anyone to take.',
              )
            : __('No conversation is waiting for an owner.'),
          rows: unassigned.rows.value,
        }),
      // an empty one shows only when it is all the pane has, or is explained
      snoozed.isActive.value &&
        (snoozed.rows.value.length ||
          snoozed.items.value?.error ||
          isExplained.value ||
          !unassigned.isActive.value) &&
        makeSection(snoozed, {
          key: 'snoozed',
          title: __('Coming back'),
          empty: isExplained.value
            ? __('Conversations you snooze wait here until they return.')
            : __('No snoozed conversation is coming back.'),
          rows: sortBySnoozeEnd(snoozed.rows.value),
        }),
    ].filter(Boolean),
  )

  return {
    sections,
    channels,
    isNoneConnected,
    isReady,
    findRow: (name) =>
      lists
        .flatMap((list) => list.rows.value)
        .find((row) => row.name === name) || null,
    /** Drop rows an action took out of their list; one snoozed again comes back with its new time. */
    removeRows: (names) => lists.forEach((list) => list.removeRows(names)),
  }
}

function makeSection(list, { rows, ...section }) {
  return {
    ...section,
    folder: list.filters.folder,
    scope: list.filters.scope,
    rows: rows.slice(0, MAX_ROWS),
    count: rows.length ? `${rows.length}${list.hasMore.value ? '+' : ''}` : '',
    hasMore: rows.length > MAX_ROWS,
    empty: list.items.value?.error
      ? __('Could not load the conversations.')
      : section.empty,
  }
}

// a list that first loads when it is needed, and again each time it comes back:
// new unassigned conversations send no event to a user with no view of them
function useLazyItems(query, isNeeded) {
  // in getInboxFilters' order: the same cache as the list's own page, so View all draws at once
  const filters = { ...query, user: null, channel: null, unread: null }
  const isActive = computed(isNeeded)
  const scope = effectScope()
  const list = shallowRef(null)
  watch(
    isActive,
    (active) => {
      if (!active) return
      if (list.value) return list.value.refresh()
      list.value = scope.run(() =>
        useInboxItems(ref(filters), { isLive: () => isActive.value }),
      )
    },
    { immediate: true },
  )
  // for the same reason, a tab that was away catches up
  watch(useDocumentVisibility(), (visibility) => {
    if (visibility === 'visible' && isActive.value) list.value.refresh()
  })
  return {
    filters,
    isActive,
    items: computed(() => list.value?.items.value),
    rows: computed(() => list.value?.rows.value || []),
    hasMore: computed(() => Boolean(list.value?.hasMore.value)),
    // not the list's own removeRows: that skips the update these rows cause
    removeRows: (names) => {
      const data = list.value?.items.value.data || []
      const kept = data.filter((row) => !names.includes(row.name))
      if (kept.length === data.length) return
      list.value.items.value.setData(kept)
      if (isActive.value) list.value.refresh()
    },
  }
}
