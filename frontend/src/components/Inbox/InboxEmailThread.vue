<!-- The Inbox pane's Email tab: the record's emails as threads by subject, each subject once as a label over its cards. The latest email is open, older ones fold to one-line cards, and more than three keep the first and last two with "N more" between; a click on a card moves no other, and a card that showed stays. What the user opens stays open, and what they fold back (the latest too) stays folded, until the item closes. The email the address names (`?email=`) opens, out of an "N more" too, and shows in place of the latest; one not loaded leaves the thread as it is. Older emails than the record's first page load at the top, on a click or when the user scrolls up to it, and show folded in full. -->
<template>
  <ScrollArea ref="scrollArea" class="min-h-0 flex-1">
    <!-- what heads the thread and scrolls with it -->
    <slot name="top" />
    <div
      class="flex w-full flex-col gap-6 pt-5"
      :class="isPhone ? 'px-3' : 'px-5'"
      :style="{ paddingBottom: `${bottomInset || 24}px` }"
    >
      <!-- the "N more" fold's look, while the server holds older emails -->
      <Button
        v-if="older?.hasMore"
        variant="ghost"
        class="w-full !px-0 !text-ink-gray-5 [&>span]:flex-1"
        :disabled="older.isLoading"
        @click="loadOlder()"
      >
        <span class="flex w-full items-center gap-2 text-xs">
          <span class="flex-1 border-t border-outline-gray-2" />
          <LoadingIndicator v-if="older.isLoading" class="size-3.5" />
          <span v-else class="lucide-chevrons-up size-3.5" aria-hidden="true" />
          {{
            older.isLoading ? __('Loading older emails') : __('Older emails')
          }}
          <span class="flex-1 border-t border-outline-gray-2" />
        </span>
      </Button>
      <section v-for="thread in threads" :key="thread.key" class="space-y-2">
        <!-- the record in the pane header is the only title; a subject labels its cards -->
        <h3 class="pb-0.5 text-base-medium text-ink-gray-6">
          {{ thread.subject || __('(No subject)') }}
        </h3>
        <template v-for="row in thread.rows" :key="row.key">
          <!-- Suite Mail's fold: a hairline, the count, a hairline, edge to edge with the cards -->
          <Button
            v-if="row.kind === 'more'"
            variant="ghost"
            class="w-full !px-0 !text-ink-gray-5 [&>span]:flex-1"
            :aria-label="__('Show {0} more emails', [row.emails.length])"
            @click="expand(row.emails)"
          >
            <span class="flex w-full items-center gap-2 text-xs">
              <span class="flex-1 border-t border-outline-gray-2" />
              <span
                class="lucide-chevrons-up-down size-3.5"
                aria-hidden="true"
              />
              {{ __('{0} more', [row.emails.length]) }}
              <span class="flex-1 border-t border-outline-gray-2" />
            </span>
          </Button>
          <InboxEmail
            v-else
            :email="row.email"
            :record="record"
            :user="user"
            :folded="row.kind === 'folded'"
            @open="open(row.email.key)"
            @fold="fold(row.email.key)"
            @changed="emit('changed')"
          />
        </template>
      </section>
    </div>
  </ScrollArea>
</template>

<script setup>
import InboxEmail from '@/components/Inbox/InboxEmail.vue'
import { isPhone } from '@/composables/phone'
import { foldEmails, groupEmailsBySubject } from '@/utils/inbox'
import { Button, LoadingIndicator, ScrollArea } from 'frappe-ui'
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

// email keys the user opened, those they folded back (the latest too), and
// those of "N more" lines the user expanded
const opened = reactive(new Set())
const folded = reactive(new Set())
const expanded = reactive(new Set())

function open(key) {
  opened.add(key)
  folded.delete(key)
}

function fold(key) {
  opened.delete(key)
  folded.add(key)
}

const latest = computed(
  () =>
    props.emails.reduce(
      (last, email) =>
        !last || (email.timestamp || '') >= (last.timestamp || '')
          ? email
          : last,
      null,
    )?.key,
)

const threads = computed(() =>
  groupEmailsBySubject(props.emails).map((thread) => ({
    ...thread,
    rows: foldEmails(thread.emails, {
      latest: latest.value,
      opened,
      expanded,
      folded,
    }),
  })),
)

// a card that showed stays out of "N more" when new or older emails join its thread
watch(threads, (_, shown) =>
  shown
    .flatMap((thread) => thread.rows)
    .filter((row) => row.kind !== 'more')
    .forEach((row) => expanded.add(row.key)),
)

function expand(emails) {
  emails.forEach((email) => expanded.add(email.key))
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
    open(key)
    expanded.add(key)
    showOpenEmail()
  },
  { immediate: true },
)

// the thread opens at the linked email's top, else the latest's, again once its body has drawn
const scrollArea = ref(null)
let settle
async function showOpenEmail() {
  await nextTick()
  // scrolls only the thread: scrollIntoView would move the page's hidden overflow too
  const scroll = () => {
    const viewport = scrollArea.value?.viewportElement
    const card = findCard(linkedKey.value || latest.value || '')
    if (!card) return
    const offset =
      card.getBoundingClientRect().top - viewport.getBoundingClientRect().top
    viewport.scrollTop += offset - 16
  }
  scroll()
  clearTimeout(settle)
  settle = setTimeout(scroll, 400)
}
onMounted(showOpenEmail)
onActivated(showOpenEmail)
onBeforeUnmount(() => clearTimeout(settle))

// a page of older emails shows in full. A click leaves the view at the top,
// on the oldest; scrolling up keeps the card the user reads where it was
let oldest = null
let keepPlace = false
function loadOlder({ keepView = false } = {}) {
  if (!props.older?.hasMore || props.older.isLoading) return
  oldest = props.emails.reduce(
    (min, email) => (email.timestamp < min ? email.timestamp : min),
    props.emails[0]?.timestamp || '',
  )
  keepPlace = keepView
  props.older.fetch()
}
watch(
  () => props.older?.isLoading,
  async (isLoading) => {
    if (isLoading || oldest === null) return
    // an email that came in meanwhile is newer: only the older page shows in full
    props.emails
      .filter((email) => email.timestamp < oldest)
      .forEach((email) => expanded.add(email.key))
    oldest = null
    // the page has not drawn yet: where the user reads now is the place to keep
    const anchor = keepPlace ? getTopCard() : null
    await nextTick()
    const card = anchor && findCard(anchor.key)
    if (card)
      scrollArea.value.viewportElement.scrollTop += getTop(card) - anchor.top
  },
)

// the first card in view, and how far it sits from the view's top
function getTopCard() {
  const viewport = scrollArea.value?.viewportElement
  const card = [...(viewport?.querySelectorAll('[data-email]') || [])].find(
    (one) =>
      one.getBoundingClientRect().bottom > viewport.getBoundingClientRect().top,
  )
  return card ? { key: card.dataset.email, top: getTop(card) } : null
}

function findCard(key) {
  return scrollArea.value?.viewportElement?.querySelector(
    `[data-email="${CSS.escape(key)}"]`,
  )
}

function getTop(card) {
  const viewport = scrollArea.value.viewportElement
  return card.getBoundingClientRect().top - viewport.getBoundingClientRect().top
}

// scrolling up to the top loads the next page; opening at the latest scrolls down
const NEAR_TOP_PX = 80
let lastScrollTop = 0
function onScroll(event) {
  const { scrollTop } = event.target
  if (scrollTop < lastScrollTop && scrollTop <= NEAR_TOP_PX)
    loadOlder({ keepView: true })
  lastScrollTop = scrollTop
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
