import { whatsappEnabled } from '@/composables/whatsapp'
import { formatPhone } from '@/utils/callLog'
import { createResource } from 'frappe-ui'
import { computed, ref, toValue, watch } from 'vue'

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
  const recipient = computed(() => chat.value || toValue(doc)?.mobile_no || '')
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
  return { messages, recipient, isRecipientKnown: heldChats.isLoaded }
}

/** The chats (WA Profiles) the record holds, as a Set of names; a refresh asked mid-load runs after it. */
function useHeldChats(doctype, docname) {
  const resource = createResource({
    url: 'crm.api.integrations.whatsapp.get_held_chats',
    method: 'GET',
    cache: ['whatsapp-held-chats', doctype, docname],
    makeParams: () => ({ doctype, name: docname }),
  })
  const names = computed(
    () => new Set((resource.data || []).map((chat) => chat.name)),
  )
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
  return { names, isLoaded, refresh }
}
