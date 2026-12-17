import { confirmChatMove } from '@/utils/whatsappRecipient'
import { call, createResource, toast } from 'frappe-ui'
import { computed, watch } from 'vue'

const API = 'crm.api.whatsapp_conversation'
const RECORD_ROUTES = {
  'CRM Lead': { name: 'Lead', param: 'leadId' },
  'CRM Deal': { name: 'Deal', param: 'dealId' },
}

/**
 * The lead or deal that holds the WhatsApp chat of this record's number, when
 * it is another one, and the move that brings the chat here. `number` is the
 * record's saved mobile number, empty while WhatsApp is off.
 */
export function useChatElsewhere({ doctype, docname, number, onMoved }) {
  const resource = createResource({
    url: `${API}.get_conversation_elsewhere`,
    method: 'GET',
    makeParams: () => ({ doctype, name: docname }),
  })
  watch(number, (value) => (value ? resource.reload() : resource.reset()), {
    immediate: true,
  })

  const holder = computed(() => (number.value && resource.data) || null)
  // the composer waits for the answer, so it never shows and then turns into the banner
  const checked = computed(
    () => !number.value || resource.fetched || Boolean(resource.error),
  )

  const recordKind = doctype === 'CRM Deal' ? __('deal') : __('lead')
  const holderKind = computed(() =>
    holder.value?.doctype === 'CRM Deal' ? __('deal') : __('lead'),
  )
  function kindOf(name) {
    return holder.value?.doctype === 'CRM Deal'
      ? __('deal {0}', [name])
      : __('lead {0}', [name])
  }
  const holderRoute = computed(
    () =>
      holder.value && {
        name: RECORD_ROUTES[holder.value.doctype].name,
        params: {
          [RECORD_ROUTES[holder.value.doctype].param]: holder.value.name,
        },
        hash: '#whatsapp',
      },
  )
  const holderCount = computed(() =>
    holder.value?.count === 1
      ? __('1 message')
      : __('{0} messages', [holder.value?.count]),
  )
  // split at the holder's name, which the tab shows as a link
  const holderText = computed(() =>
    __(
      'This number is already in a chat on {0}, so its replies arrive there. Move the chat to this {1}?',
      [kindOf('{0}'), recordKind],
    ).split('{0}'),
  )

  const emptyText = computed(() =>
    __(
      'Replies to this number arrive on {0} ({1}). Move the chat here to message them from this {2}.',
      ['{0}', holderCount.value, recordKind],
    ).split('{0}'),
  )

  async function moveHere() {
    const warning = {
      text: __(
        'The chat with this number is on {0} ({1}). It will move to this {2}, and new replies will come here.',
        [kindOf('{0}'), holderCount.value, recordKind],
      ).split('{0}'),
      link: { to: holderRoute.value, label: holder.value?.title },
    }
    if (!(await confirmChatMove(warning))) return
    try {
      await call(`${API}.move_conversation_here`, { doctype, name: docname })
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not move the WhatsApp chat'))
      return
    }
    toast.success(__('WhatsApp chat moved here'))
    onMoved?.()
    resource.reload()
  }

  return {
    holder,
    holderKind,
    holderRoute,
    holderText,
    emptyText,
    recordKind,
    checked,
    moveHere,
  }
}
