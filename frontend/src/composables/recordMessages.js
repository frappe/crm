import { whatsappEnabled } from '@/composables/whatsapp'
import { formatPhone } from '@/utils/callLog'
import { computed, ref, toValue, watch } from 'vue'

/** The chat of whoever wrote last, as its WA Profile. */
export function getLatestWriter(messages) {
  return (
    messages.findLast((message) => message.direction === 'Incoming')?.to || ''
  )
}

/**
 * Where a reply goes: the record's mobile number, else whoever wrote last. The
 * number wins because the move of a chat to another record follows it.
 */
export function getReplyRecipient(messages, mobileNo) {
  return mobileNo || getLatestWriter(messages)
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
 * gives them. A deal also has the messages of the lead it was converted from.
 * The caller passes `useMessages`, so this file loads without the whatsapp app.
 */
export function useRecordMessages(useMessages, doctype, docname, doc) {
  const references = computed(() => {
    const list = [[doctype, docname]]
    const lead = doctype === 'CRM Deal' && toValue(doc)?.lead
    if (lead) list.push(['CRM Lead', lead])
    return list
  })
  // the recipient cannot read the messages of the controller it builds, so it reads a copy
  const writer = ref('')
  const messages = useMessages({
    references,
    to: () => toValue(doc)?.mobile_no || writer.value,
    enabled: whatsappEnabled,
  })
  watch(
    () => getLatestWriter(messages.messages),
    (to) => (writer.value = to),
    { immediate: true },
  )
  return messages
}
