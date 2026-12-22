import { whatsappEnabled } from '@/composables/whatsapp'
import { formatPhone, phoneDigits } from '@/utils/callLog'
import { createResource, dayjsLocal } from 'frappe-ui'
import { computed, onScopeDispose, ref, toValue, watch } from 'vue'

// Meta's customer service window: free-form messages reach a person for this long after they write
const WINDOW_HOURS = 24

/** The chat (WA Profile) of the latest message, either way, that the record holds; '' when none. */
export function getLatestChat(messages, heldChats) {
  return (
    messages.findLast(
      (message) => !message.reaction && heldChats.has(message.to),
    )?.to || ''
  )
}

/**
 * Where a reply goes: the chat of the latest message that the record holds, else its mobile
 * number. A chat that moved to another record, or that a number change let go, still shows
 * its old messages here, but a reply into it would arrive on the other record.
 */
export function getReplyRecipient(messages, mobileNo, heldChats) {
  return getLatestChat(messages, heldChats) || mobileNo || ''
}

/** Who a reply goes to: the writer of the recipient chat, else `fallback` (the record's name). */
export function getRecipientName(messages, recipient, people, fallback) {
  const message = messages.findLast(
    (message) => message.direction === 'Incoming' && message.to === recipient,
  )
  return message ? getWriterName(message, people) : fallback
}

/**
 * The record's person whose number wrote an incoming message, or null.
 * `people` is the record's people (`useRecordPeople`).
 */
export function getWriterPerson(message, people) {
  return message.sender_phone && people
    ? people.find({ phone: message.sender_phone })
    : null
}

/** What a writer goes by: the record's person, else their WhatsApp name, else their number. */
export function getWriterName(message, people) {
  return (
    getWriterPerson(message, people)?.full_name ||
    message.sender_name ||
    formatPhone(message.sender_phone)
  )
}

/** A writer's avatar: the record's person's photo and name, else their WhatsApp name; a bare number gets none. */
export function getWriterAvatar(message, people) {
  const person = getWriterPerson(message, people)
  return {
    label: person?.full_name || message.sender_name || '',
    image: person?.image,
  }
}

/**
 * Who a reply can go to when the record holds two or more chats: `{ to, phone, lastIncoming }`
 * per held chat, newest first so the default (`getLatestChat`) leads, then the record's mobile
 * number as `{ to, phone, isMobile }` when it is none of the chats. Empty with fewer than two
 * chats: the composer then has no picker. `heldChats` is `get_held_chats`'s `{ name, phone_number }`.
 */
export function getChatRows(messages, heldChats, mobileNo) {
  if (heldChats.length < 2) return []
  const { lastIndex, lastIncoming } = getLatestByChat(messages)
  const position = (chat) => lastIndex.get(chat.name) ?? -1
  const rows = [...heldChats]
    .sort((a, b) => position(b) - position(a))
    .map((chat) => ({
      to: chat.name,
      phone: chat.phone_number || '',
      lastIncoming: lastIncoming.get(chat.name) || null,
    }))
  const number = phoneDigits(mobileNo)
  if (number && !rows.some((row) => phoneDigits(row.phone) === number)) {
    rows.push({
      to: mobileNo,
      phone: mobileNo,
      lastIncoming: null,
      isMobile: true,
    })
  }
  return rows
}

/** The row a reply to `recipient` goes through: by chat, else by number (a number reaches its chat). */
export function findChatRow(rows, recipient) {
  const number = phoneDigits(recipient)
  return (
    rows.find((row) => row.to === recipient) ||
    (number && rows.find((row) => phoneDigits(row.phone) === number)) ||
    null
  )
}

/** What a chat row goes by: its writer (`getWriterName`), else the record's person with its number, else the number. */
export function getChatName(row, people) {
  if (row.lastIncoming) return getWriterName(row.lastIncoming, people)
  return people?.find({ phone: row.phone })?.full_name || formatPhone(row.phone)
}

/**
 * A chat's 24-hour window, shaped as `@whatsapp/ui`'s `serviceWindow`: open until 24 hours
 * after its person's last incoming message, unopened when they never wrote.
 */
export function getChatWindow(lastIncoming, now) {
  if (!lastIncoming?.creation) return { status: 'unopened', expiresAt: null }
  const expiresAt = dayjsLocal(lastIncoming.creation).add(WINDOW_HOURS, 'hour')
  return {
    status: expiresAt.valueOf() > now ? 'open' : 'closed',
    expiresAt: expiresAt.toDate(),
  }
}

/**
 * A lead's or deal's WhatsApp messages, as `@whatsapp/ui`'s `useMessages`
 * gives them, and where a reply goes (`getReplyRecipient`). A deal also has the
 * messages of the lead it was converted from. The caller passes `useMessages`,
 * so this file loads without the whatsapp app.
 */
export function useRecordMessages(useMessages, doctype, docname, doc) {
  const references = computed(() => {
    const list = [[doctype, docname]]
    const lead = doctype === 'CRM Deal' && toValue(doc)?.lead
    if (lead) list.push(['CRM Lead', lead])
    return list
  })
  const heldChats = useHeldChats(doctype, docname)
  // the recipient cannot read the messages of the controller it builds, so it reads a copy
  const chat = ref('')
  // the user's pick in the To line, kept while this record is open; a new message does not change it
  const picked = ref('')
  const recipient = computed(() => {
    const mobileNo = toValue(doc)?.mobile_no || ''
    const to = picked.value
    const isPickable =
      heldChats.names.value.size > 1 &&
      (heldChats.names.value.has(to) || to === mobileNo)
    return (to && isPickable && to) || chat.value || mobileNo
  })
  const messages = useMessages({
    references,
    to: () => recipient.value,
    enabled: whatsappEnabled,
  })
  watch(
    () => getLatestChat(messages.messages, heldChats.names.value),
    (to) => (chat.value = to),
    { immediate: true },
  )
  // a new writer, a moved chat or a number change can change what the record holds
  watch(
    () => !messages.loading && messages.messages.at(-1)?.to,
    (to) => to && !heldChats.names.value.has(to) && heldChats.refresh(),
  )
  // a save, such as a number change, may let a chat go or take one: asked once it is saved
  watch(
    () => [toValue(doc)?.name, toValue(doc)?.modified],
    ([name, modified], [loadedName, before]) =>
      name && name === loadedName && modified !== before && heldChats.refresh(),
  )
  const chatRows = computed(() =>
    getChatRows(
      messages.messages,
      heldChats.list.value,
      toValue(doc)?.mobile_no,
    ),
  )
  const chatWindow = useChatWindow(chatRows, recipient)

  /** Send to `to`, a chat the record holds or its mobile number. */
  function pickChat(to) {
    picked.value = to
  }

  /** Quote a message and send to its chat, so the quote and the recipient match. */
  function replyTo(message) {
    messages.setReplyTo(message)
    const names = heldChats.names.value
    if (names.size > 1 && names.has(message.to)) pickChat(message.to)
  }

  return {
    messages,
    recipient,
    isRecipientKnown: heldChats.isLoaded,
    chatRows,
    chatWindow,
    pickChat,
    replyTo,
  }
}

/**
 * The recipient's own 24-hour window while the To line shows, else null (the composer keeps
 * the record-wide one). It closes on time, without a reload, as `useMessages`' does.
 */
function useChatWindow(chatRows, recipient) {
  // ticks when the shown window closes; a new pick reads the clock afresh
  const closings = ref(0)
  const chatWindow = computed(() => {
    void closings.value
    const row = findChatRow(chatRows.value, recipient.value)
    return row ? getChatWindow(row.lastIncoming, Date.now()) : null
  })
  let timer
  watch(
    () => chatWindow.value?.expiresAt?.valueOf(),
    (expiresAt) => {
      clearTimeout(timer)
      const wait = (expiresAt ?? 0) - Date.now()
      if (wait > 0) timer = setTimeout(() => closings.value++, wait)
    },
    { immediate: true },
  )
  onScopeDispose(() => clearTimeout(timer))
  return chatWindow
}

/** Each chat's last message index (reactions aside) and last incoming message. */
function getLatestByChat(messages) {
  const lastIndex = new Map()
  const lastIncoming = new Map()
  messages.forEach((message, index) => {
    if (message.reaction) return
    lastIndex.set(message.to, index)
    if (message.direction === 'Incoming') lastIncoming.set(message.to, message)
  })
  return { lastIndex, lastIncoming }
}

/** The chats (WA Profiles) the record holds, as a list and a Set of names; a refresh asked mid-load runs after it. */
function useHeldChats(doctype, docname) {
  const resource = createResource({
    url: 'crm.api.integrations.whatsapp.get_held_chats',
    method: 'GET',
    cache: ['whatsapp-held-chats', doctype, docname],
    makeParams: () => ({ doctype, name: docname }),
  })
  const list = computed(() => resource.data || [])
  const names = computed(() => new Set(list.value.map((chat) => chat.name)))
  const isLoaded = computed(
    () =>
      !whatsappEnabled.value ||
      resource.data != null ||
      Boolean(resource.error),
  )
  let isRefreshQueued = false
  function refresh() {
    if (!whatsappEnabled.value) return
    if (resource.loading) isRefreshQueued = true
    else resource.reload()
  }
  watch(
    () => resource.loading,
    (loading) => {
      if (loading || !isRefreshQueued) return
      isRefreshQueued = false
      resource.reload()
    },
  )
  watch(
    () => whatsappEnabled.value,
    (enabled) => enabled && refresh(),
    { immediate: true },
  )
  return { list, names, isLoaded, refresh }
}
