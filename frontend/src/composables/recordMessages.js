import { whatsappEnabled } from '@/composables/whatsapp'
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
