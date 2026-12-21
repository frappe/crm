<!-- The Inbox pane's Email tab: the record's emails as threads by subject, each subject once as a label over its cards. The latest email is open, older ones fold to one-line cards, and more than three folded in a row keep the first and last two with "N more" between. What the user opens stays open, and what they fold back (the latest too) stays folded, until the item closes. -->
<template>
  <ScrollArea ref="scrollArea" class="min-h-0 flex-1">
    <div
      class="flex w-full flex-col gap-6 pt-5"
      :class="isPhone ? 'px-3' : 'px-5'"
      :style="{ paddingBottom: `${bottomInset || 24}px` }"
    >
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
import { Button, ScrollArea } from 'frappe-ui'
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
} from 'vue'

const props = defineProps({
  /** The record's email rows. */
  emails: { type: Array, required: true },
  /** The record, `{ doctype, name }`; none for an Unmatched sender's emails. */
  record: { type: Object, default: null },
  /** The session user's email address. */
  user: { type: String, required: true },
  /** Room kept clear at the foot for the composer. */
  bottomInset: { type: Number, default: 0 },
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

function expand(emails) {
  emails.forEach((email) => expanded.add(email.key))
}

// the thread opens at the latest email's top, again once its body has drawn
const scrollArea = ref(null)
let settle
async function showLatest() {
  await nextTick()
  // scrolls only the thread: scrollIntoView would move the page's hidden overflow too
  const scroll = () => {
    const viewport = scrollArea.value?.viewportElement
    const card = viewport?.querySelector(
      `[data-email="${CSS.escape(latest.value || '')}"]`,
    )
    if (!card) return
    const offset =
      card.getBoundingClientRect().top - viewport.getBoundingClientRect().top
    viewport.scrollTop += offset - 16
  }
  scroll()
  clearTimeout(settle)
  settle = setTimeout(scroll, 400)
}
onMounted(showLatest)
onActivated(showLatest)
onBeforeUnmount(() => clearTimeout(settle))
</script>
