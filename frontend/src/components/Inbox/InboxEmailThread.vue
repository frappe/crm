<!-- The Inbox pane's Email tab: the record's emails as threads by subject, each under its head (InboxThreadHead). The thread with the latest email is open, the others are one line; an open thread has its earlier emails in one line, "6 earlier emails", and its latest email in full. What the user opens or closes stays so until the item closes. Only a click moves with a height transition, and what is above it stays; emails that arrive or load leave what the user reads in place. The email the address names (`?email=`) opens, its thread and the earlier line with it, and shows in place of the latest; one not loaded leaves the thread as it is. Older emails than the record's first page load at the top, on a click or when the user scrolls up to it, and join their threads' earlier line. -->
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
      <!-- a hairline between threads, with more room under an open one -->
      <section
        v-for="(thread, i) in threads"
        :key="thread.key"
        class="flex flex-col py-1 first:pt-0"
        :class="{ 'border-t border-outline-gray-1': i }"
      >
        <InboxThreadHead
          :subject="thread.subject"
          :emails="thread.emails"
          :canReply="Boolean(record)"
          :hasOlder="Boolean(older?.hasMore)"
          :user="user"
          :open="thread.isOpen"
          :allOpen="thread.allOpen"
          :collapsed="thread.isCollapsed"
          @toggle="toggleThread(thread)"
          @expandAll="expandAll(thread)"
          @collapseAll="collapseAll(thread)"
        />
        <SmoothHeight :open="thread.isOpen" keep>
          <div class="pb-2 pt-2">
            <!-- every email has its place, a hidden one with no height: the rows that come and go move by their heights -->
            <template v-for="slot in thread.slots" :key="slot.email.key">
              <SmoothHeight :open="slot.kind !== 'hidden'">
                <div v-if="slot.hasRule" :class="RULE" aria-hidden="true" />
                <InboxEmail
                  :email="slot.email"
                  :record="record"
                  :user="user"
                  :folded="slot.kind !== 'open'"
                  @open="openEmail(slot.email.key)"
                  @fold="foldEmail(slot.email.key)"
                  @changed="emit('changed')"
                />
              </SmoothHeight>
              <SmoothHeight :open="slot.hasLine">
                <div v-if="slot.hasRule" :class="RULE" aria-hidden="true" />
                <InboxFoldLine
                  icon="lucide-chevrons-up-down"
                  :label="__('{0} earlier emails', [slot.earlier.length])"
                  :range="getTimeRange(slot.earlier)"
                  aria-expanded="false"
                  @click="showEarlier(thread, slot.email.key, $event)"
                />
              </SmoothHeight>
            </template>
          </div>
        </SmoothHeight>
      </section>
    </div>
  </ScrollArea>
</template>

<script setup>
import InboxEmail from '@/components/Inbox/InboxEmail.vue'
import InboxFoldLine from '@/components/Inbox/InboxFoldLine.vue'
import InboxThreadHead from '@/components/Inbox/InboxThreadHead.vue'
import SmoothHeight from '@/components/SmoothHeight.vue'
import { isPhone } from '@/composables/phone'
import { useHeightsAtOnce } from '@/composables/smoothHeight'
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

// between emails, from the names on: lighter than between threads
const RULE = 'ml-9 border-t border-outline-gray-1'

// by thread key: the open threads, and those whose earlier emails show a row
// each; by email key: those the user opened, and those they folded back (a
// thread's latest too)
const openThreads = reactive(new Set())
const expandedThreads = reactive(new Set())
const opened = reactive(new Set())
const folded = reactive(new Set())

// what the user did not click switches at once, so the view can hold or find its place
const drawAtOnce = useHeightsAtOnce()

const groups = computed(() => groupEmailsBySubject(props.emails))
const threads = computed(() =>
  groups.value.map((group) => {
    const rows = getRows(group)
    return {
      ...group,
      slots: getSlots(rows, group.emails),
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

// the rows by email. Those the "earlier emails" line stands for are hidden, and
// the first of them holds the line. `earlier` is what the line counts, or would:
// it still reads the same while it closes
function getSlots(rows, emails) {
  const slots = rows.flatMap((row) =>
    row.kind === 'more'
      ? row.emails.map((email, i) => ({
          kind: 'hidden',
          email,
          hasLine: !i,
          earlier: row.emails,
        }))
      : { kind: row.kind, email: row.email, hasLine: false },
  )
  return slots.map((slot, i) => ({
    earlier: emails.slice(i, -1),
    ...slot,
    hasRule: i > 0,
  }))
}

// a row that shows stays as it is when new or older emails join its thread: the
// latest email the user reads stays open, a folded one keeps its own row. Runs
// before a new latest email opens its thread: one that was closed shows as it
// first opens. A reload with the same emails changes nothing
watch(groups, (now, before) => {
  const keys = new Map(now.map((group) => [group.key, emailKeys(group)]))
  const changed = before.filter(
    (group) => keys.get(group.key) !== emailKeys(group),
  )
  if (!changed.length && now.length === before.length) return
  for (const group of changed.filter(({ key }) => openThreads.has(key)))
    for (const { kind, key } of getRows(group)) {
      if (kind === 'open') opened.add(key)
      if (kind === 'folded') folded.add(key)
    }
  keepPlace()
})
function emailKeys({ emails }) {
  return emails.map((email) => email.key).join('\n')
}

// threads sort by their latest email. The last one opens, and stays open when
// a new email in another thread takes its place
const latest = computed(() => groups.value.at(-1)?.emails.at(-1)?.key)
watch(
  () => groups.value.at(-1)?.key,
  (key) => key !== undefined && openThreads.add(key),
  { immediate: true },
)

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
  findCard(firstKey)
    ?.querySelector('[data-email-head]')
    ?.focus({ preventScroll: true })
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
// body has drawn; at its thread's head when no other email's row is between,
// or when the user closed the thread
const scrollArea = ref(null)
let settle
async function showOpenEmail() {
  await drawAtOnce()
  const scroll = () => {
    const viewport = scrollArea.value?.viewportElement
    if (!viewport) return
    const card = findCard(linkedKey.value) || findCard(latest.value)
    const section =
      card?.closest('section') ||
      [...viewport.querySelectorAll('section')].at(-1)
    if (!section) return
    const isFirst = !card || findShown('[data-email]', section)[0] === card
    scrollBy(getTop(isFirst ? section.firstElementChild : card) - 16)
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

// a click on "Older emails" leaves the view at the top, on the oldest
let showsOldest = false
function loadOlder({ keepView = false } = {}) {
  if (!props.older?.hasMore || props.older.isLoading) return
  showsOldest = !keepView
  props.older.fetch()
}
// the "Older emails" line may go
watch(
  () => props.older?.isLoading,
  async (isLoading) => {
    if (isLoading) return
    await keepPlace()
    showsOldest = false
  },
)

// emails that arrive or load, in as many responses as they come, leave what the
// user reads where it is, a thread that moves below another too
async function keepPlace() {
  if (showsOldest) return
  // the page has not drawn yet: where the user reads now is the place to keep
  const anchors = getAnchors()
  await drawAtOnce()
  const anchor = anchors.find(({ element }) => isShown(element))
  if (anchor) scrollBy(getTop(anchor.element) - anchor.top)
}

// what can hold the view in place, best first, and how far each sits from the
// view's top: the emails from the first in view on, then the threads
function getAnchors() {
  const viewport = scrollArea.value?.viewportElement
  if (!viewport) return []
  const viewTop = viewport.getBoundingClientRect().top
  return ['[data-email]', 'section'].flatMap((selector) =>
    findShown(selector, viewport)
      .filter((element) => element.getBoundingClientRect().bottom > viewTop)
      .map((element) => ({ element, top: getTop(element) })),
  )
}

function findCard(key) {
  const viewport = scrollArea.value?.viewportElement
  if (!key || !viewport) return
  return findShown(`[data-email="${CSS.escape(key)}"]`, viewport)[0]
}

function findShown(selector, root) {
  return [...root.querySelectorAll(selector)].filter(isShown)
}

// a closed thread keeps its emails in the DOM, inert
function isShown(element) {
  return element.isConnected && !element.closest('[inert]')
}

function getTop(card) {
  const viewport = scrollArea.value.viewportElement
  return card.getBoundingClientRect().top - viewport.getBoundingClientRect().top
}

// scrolls only the thread (scrollIntoView would move the page's hidden overflow
// too), and is not the user scrolling up
function scrollBy(distance) {
  const viewport = scrollArea.value.viewportElement
  // even the same place, written, would stop a scroll under way
  if (Math.abs(distance) >= 0.5) viewport.scrollTop += distance
  lastScrollTop = viewport.scrollTop
  lastHeight = viewport.scrollHeight
}

// scrolling up to the top loads the next page. A thread that closes makes the
// list shorter, and the browser then moves the view up to the list's end, a
// little per frame: that loads nothing
const NEAR_TOP_PX = 80
let lastScrollTop = 0
let lastHeight = 0
function onScroll(event) {
  const { scrollTop, scrollHeight, clientHeight } = event.target
  const isAtEnd = scrollTop + clientHeight >= scrollHeight - 1
  const isUp =
    scrollTop < lastScrollTop && scrollHeight >= lastHeight && !isAtEnd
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
