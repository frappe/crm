import { isSettled } from '@/composables/inboxItems'
import { showSettings } from '@/composables/settings'
import { callEnabled, loadTelephony } from '@/composables/telephony'
import {
  isWhatsAppInstalled,
  reloadWhatsAppEnabled,
  whatsappEnabled,
} from '@/composables/whatsapp'
import { usersStore } from '@/stores/users'
import { createResource } from 'frappe-ui'
import { computed, shallowRef, watch } from 'vue'

/**
 * The channels that bring conversations in, for a manager, who can connect
 * them: `{ key, channel, label, connected }`, `key` the channel's settings page.
 * The states load once `isNeeded` is first true, and again when Settings closes.
 * A channel whose state the user cannot read, or that failed to load, is left out.
 */
export function useInboxChannels(isNeeded) {
  const { isManager } = usersStore()
  const isWanted = computed(() => isNeeded() && isManager())
  const mailbox = shallowRef(null)
  const calls = shallowRef(null)
  // a manager who may not read Email Accounts is refused: Email is left out
  const loadMailbox = () => mailbox.value.reload().catch(() => {})
  watch(
    isWanted,
    (wanted) => {
      if (!wanted || mailbox.value) return
      mailbox.value = createResource({
        url: 'frappe.client.get_list',
        method: 'GET',
        cache: 'Inbox Incoming Email Account',
        params: {
          doctype: 'Email Account',
          filters: JSON.stringify({ enable_incoming: 1 }),
          limit_page_length: 1,
        },
      })
      loadMailbox()
      calls.value = loadTelephony()
    },
    { immediate: true },
  )
  // Settings opens over the page: a channel may have been connected there;
  // the telephony page sets its own state
  watch(showSettings, (open) => {
    if (open || !mailbox.value) return
    loadMailbox()
    reloadWhatsAppEnabled()
  })

  const isReady = computed(
    () =>
      !isWanted.value || (isSettled(mailbox.value) && isSettled(calls.value)),
  )
  const channels = computed(() => {
    if (!isWanted.value || !isReady.value) return []
    return [
      !mailbox.value.error && {
        key: 'email-accounts',
        channel: 'Email',
        label: __('Email'),
        connected: Boolean(mailbox.value.data?.length),
      },
      isWhatsAppInstalled.value && {
        key: 'whatsapp',
        channel: 'WhatsApp',
        label: __('WhatsApp'),
        connected: whatsappEnabled.value,
      },
      !calls.value.error && {
        key: 'telephony',
        channel: 'Call',
        label: __('Calls'),
        connected: callEnabled.value,
      },
    ].filter(Boolean)
  })

  return {
    channels,
    isReady,
    /** A manager's CRM that no channel can reach yet. */
    isNoneConnected: computed(
      () =>
        channels.value.length > 0 &&
        !mailbox.value.error &&
        !calls.value.error &&
        channels.value.every((channel) => !channel.connected),
    ),
  }
}
