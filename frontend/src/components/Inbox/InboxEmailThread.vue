<!-- The Inbox pane's Email tab: the record's emails as threads by subject, each under its head (InboxThreadHead). The thread with the latest email is open, the others are one line; an open thread has its earlier emails in one line, "6 earlier emails", and its latest email in full. What the user opens or closes stays so until the item closes: a click moves no other row, nor do emails that arrive or load. The email the address names (`?email=`) opens, its thread and the earlier line with it, and shows in place of the latest; one not loaded leaves the thread as it is. Older emails than the record's first page load at the top, on a click or when the user scrolls up to it, and join their threads' earlier line. -->
<template>
  <ScrollArea ref="scrollArea" class="min-h-0 flex-1">
    <!-- what heads the thread and scrolls with it -->
    <slot name="top" />
    <div
      class="flex w-full flex-col pt-4"
      :class="isPhone ? 'px-4' : 'px-5'"
      :style="{ paddingBottom: `${bottomInset || 24}px` }"
      @pointerdown.capture="stopSettling"
      @wheel.passive="stopSettling"
    >
      <InboxFoldLine
        v-if="older?.hasMore"
        icon="lucide-chevrons-up"
        :label="
          older.isLoading ? __('Loading older emails') : __('Older emails')
        "
        :loading="older.isLoading"
        @click="loadOlder()"
      />
      <!-- a hairline between threads, with more room around an open one -->
      <section
        v-for="(thread, i) in threads"
        :key="thread.key"
        class="flex flex-col first:pt-0 last:pb-0"
        :class="[
          i && 'border-t border-outline-gray-1',
          thread.isOpen ? 'pb-3 pt-5' : 'py-1',
        ]"
      >
        <InboxThreadHead
          :subject="thread.subject"
          :emails="thread.emails"
          :hasOlder="Boolean(older?.hasMore)"
          :user="user"
          :open="thread.isOpen"
          :allOpen="thread.allOpen"
          :collapsed="thread.isCollapsed"
          @toggle="toggleThread(thread)"
          @expandAll="expandAll(thread)"
          @collapseAll="collapseAll(thread)"
        />
        <template v-if="thread.isOpen">
          <div
            v-for="(row, j) in thread.rows"
            :key="row.key"
            :class="!j && (row.kind === 'open' ? 'mt-1.5' : 'mt-3')"
          >
            <!-- between emails, from the names on: lighter than between threads -->
            <div
              v-if="j"
              class="ml-9 border-t border-outline-gray-1"
              aria-hidden="true"
            />
            <InboxFoldLine
              v-if="row.kind === 'more'"
              icon="lucide-chevrons-up-down"
              :label="__('{0} earlier emails', [row.emails.length])"
              :range="getTimeRange(row.emails)"
              aria-expanded="false"
              @click="showEarlier(thread, row.emails[0].key, $event)"
            />
            <InboxEmail
              v-else
              :email="row.email"
              :record="record"
              :user="user"
              :folded="row.kind === 'folded'"
              @open="openEmail(row.email.key)"
              @fold="foldEmail(row.email.key)"
              @changed="emit('changed')"
            />
          </div>
        </template>
      </section>
    </div>
  </ScrollArea>
</template>

<script setup>
import InboxEmail from '@/components/Inbox/InboxEmail.vue'
import InboxFoldLine from '@/components/Inbox/InboxFoldLine.vue'
import InboxThreadHead from '@/components/Inbox/InboxThreadHead.vue'
import { isPhone } from '@/composables/phone'
import { foldEmails, groupEmailsBySubject } from '@/utils/inbox'
import { getTimeRange } from '@/utils/inboxThread'
import { ScrollArea } from 'frappe-ui'
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'

const props = defineProps({
  /** The record's email rows. */
  emails: { type: Array, required: true },
  /** The Communication the address names (`?email=`), opened and shown. */
  linkedEmail: { type: String, default: '' },
  /** The record, `{ doctype, name }`; none for an Unmatched sender's emails. */
  record: { type: Object, default: null },
  /** The session user's email address. */
  user: { type: String, required: true },
  /** Room kept clear at the foot for the composer. */
  bottomInset: { type: Number, default: 0 },
  /** useRecordActivities' `olderEmails`: `{ hasMore, isLoading, fetch }`. */
  older: { type: Object, default: null },
})

const emit = defineEmits(['changed'])

// by thread key: the open threads, and those whose earlier emails show a row
// each; by email key: those the user opened, and those they folded back (a
// thread's latest too)
const openThreads = reactive(new Set())
const expandedThreads = reactive(new Set())
const opened = reactive(new Set())
const folded = reactive(new Set())

const groups = computed(() => groupEmailsBySubject(props.emails))
const threads = computed(() =>
  groups.value.map((group) => {
    const rows = getRows(group)
    return {
      ...group,
      rows,
      isOpen: openThreads.has(group.key),
      allOpen: rows.every((row) => row.kind === 'open'),
      // as it first opens: the latest email, and one row for all before it
      isCollapsed:
        rows.length < 3 &&
        rows.at(-1).kind === 'open' &&
        (rows.length === 1 || rows[0].kind !== 'open'),
    }
  }),
)

function getRows({ key, emails }) {
  return foldEmails(emails, {
    opened,
    folded,
    expanded: expandedThreads.has(key),
  })
}

// threads sort by their latest email. The last one opens, and stays open when
// a new email in another thread takes its place
const latest = computed(() => groups.value.at(-1)?.emails.at(-1)?.key)
watch(
  () => groups.value.at(-1)?.key,
  (key) => key !== undefined && openThreads.add(key),
  { immediate: true },
)

// a row that shows stays as it is when new or older emails join its thread: the
// latest email the user reads stays open, a folded one keeps its own row
watch(groups, (_, before) => {
  for (const group of before.filter(({ key }) => openThreads.has(key)))
    for (const { kind, key } of getRows(group)) {
      if (kind === 'open') opened.add(key)
      if (kind === 'folded') folded.add(key)
    }
})

function toggleThread({ key, isOpen }) {
  if (isOpen) openThreads.delete(key)
  else openThreads.add(key)
}

// the earlier emails' line gives way to a row each; from the keyboard (a click
// with no detail) the focus goes to the first
async function showEarlier(thread, firstKey, event) {
  expandedThreads.add(thread.key)
  if (event.detail) return
  await nextTick()
  findCard(firstKey)?.focus({ preventScroll: true })
}

function openEmail(key) {
  opened.add(key)
  folded.delete(key)
}

function foldEmail(key) {
  opened.delete(key)
  folded.add(key)
}

function expandAll({ key, emails }) {
  expandedThreads.add(key)
  emails.forEach((email) => openEmail(email.key))
}

function collapseAll({ key, emails }) {
  expandedThreads.delete(key)
  emails.forEach((email) => {
    opened.delete(email.key)
    folded.delete(email.key)
  })
}

const linkedKey = computed(
  () =>
    props.linkedEmail &&
    props.emails.find((email) => email.data?.name === props.linkedEmail)?.key,
)
// once per linked email: the user may fold it back after
watch(
  linkedKey,
  (key) => {
    if (!key) return
    const thread = groups.value.find(({ emails }) =>
      emails.some((email) => email.key === key),
    )
    openThreads.add(thread.key)
    if (key !== thread.emails.at(-1).key) expandedThreads.add(thread.key)
    openEmail(key)
    showOpenEmail()
  },
  { immediate: true },
)

// the pane opens at the linked email's top, else the latest's, again once its
// body has drawn; at its thread's head when no other email's row is between
const scrollArea = ref(null)
let settle
async function showOpenEmail() {
  await nextTick()
  // scrolls only the thread: scrollIntoView would move the page's hidden overflow too
  const scroll = () => {
    const viewport = scrollArea.value?.viewportElement
    // the linked one's thread may be closed by now
    const card = findCard(linkedKey.value) || findCard(latest.value)
    if (!card) return
    const section = card.closest('section')
    const isFirst = section.querySelector('[data-email]') === card
    viewport.scrollTop +=
      getTop(isFirst ? section.firstElementChild : card) - 16
    // not the user scrolling up
    lastScrollTop = viewport.scrollTop
  }
  scroll()
  clearTimeout(settle)
  settle = setTimeout(scroll, 400)
}
onMounted(showOpenEmail)
onActivated(showOpenEmail)
onBeforeUnmount(stopSettling)

// the second scroll never moves the row the user is about to click
function stopSettling() {
  clearTimeout(settle)
}

// a click on "Older emails" leaves the view at the top, on the oldest;
// scrolling up keeps what the user reads where it was
let keepPlace = false
function loadOlder({ keepView = false } = {}) {
  if (!props.older?.hasMore || props.older.isLoading) return
  keepPlace = keepView
  props.older.fetch()
}
watch(
  () => props.older?.isLoading,
  async (isLoading) => {
    if (isLoading || !keepPlace) return
    keepPlace = false
    // the page has not drawn yet: where the user reads now is the place to keep
    const anchors = getAnchors()
    await nextTick()
    const anchor = anchors.find(({ element }) => element.isConnected)
    if (anchor)
      scrollArea.value.viewportElement.scrollTop +=
        getTop(anchor.element) - anchor.top
  },
)

// what can hold the view in place, best first, and how far each sits from the
// view's top: the emails from the first in view on, then the threads
function getAnchors() {
  const viewport = scrollArea.value?.viewportElement
  if (!viewport) return []
  const viewTop = viewport.getBoundingClientRect().top
  return ['[data-email]', 'section'].flatMap((selector) =>
    [...viewport.querySelectorAll(selector)]
      .filter((element) => element.getBoundingClientRect().bottom > viewTop)
      .map((element) => ({ element, top: getTop(element) })),
  )
}

function findCard(key) {
  return (
    key &&
    scrollArea.value?.viewportElement?.querySelector(
      `[data-email="${CSS.escape(key)}"]`,
    )
  )
}

function getTop(card) {
  const viewport = scrollArea.value.viewportElement
  return card.getBoundingClientRect().top - viewport.getBoundingClientRect().top
}

// scrolling up to the top loads the next page. A thread that closes makes the
// list shorter, and the browser then moves the view up: that loads nothing
const NEAR_TOP_PX = 80
let lastScrollTop = 0
let lastHeight = 0
function onScroll(event) {
  const { scrollTop, scrollHeight } = event.target
  const isUp = scrollTop < lastScrollTop && scrollHeight >= lastHeight
  if (isUp && scrollTop <= NEAR_TOP_PX) loadOlder({ keepView: true })
  lastScrollTop = scrollTop
  lastHeight = scrollHeight
}
onMounted(() =>
  scrollArea.value?.viewportElement?.addEventListener('scroll', onScroll, {
    passive: true,
  }),
)
onBeforeUnmount(() =>
  scrollArea.value?.viewportElement?.removeEventListener('scroll', onScroll),
)
</script>
