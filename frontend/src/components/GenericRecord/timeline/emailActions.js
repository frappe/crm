import {
  hasEmailDraft,
  openEmail,
  replyDraft,
} from '@framework/ui/components/Composer'
import { call, toast } from 'frappe-ui'
import { computed, reactive, ref } from 'vue'
import { forwardDraft } from './forwardDraft'
import { useScheduledEmailActions } from './scheduledEmail'

/**
 * An email row's actions. `row` is a getter of `{ email, doctype, name, user, menu }`:
 * the email, the record whose writer a reply opens, the session user's address
 * and the row's own menu groups. Reply, Reply all and Forward, then the menu; a
 * scheduled email has Send now, Edit and Delete in the menu instead of the
 * replies. `changed` runs after a scheduled-email action.
 */
export function useEmailActions(row, changed) {
  // not on an email still sending or waiting to go out
  const replyable = computed(() => {
    const { email } = row()
    return !email.pending && email.data.deliveryStatus !== 'Scheduled'
  })

  const scheduled = useScheduledEmailActions(
    computed(() => {
      const { email, doctype, name } = row()
      return { email, doctype, name }
    }),
    changed,
  )
  const menuGroups = computed(() => [
    ...scheduled.groups.value,
    ...(row().menu || []),
  ])

  const contextGroups = computed(() => [
    ...(replyable.value
      ? [
          {
            items: [
              {
                label: __('Reply'),
                icon: 'lucide-reply',
                onClick: () => reply(),
              },
              {
                label: __('Reply all'),
                icon: 'lucide-reply-all',
                onClick: () => reply(true),
              },
              {
                label: __('Forward'),
                icon: 'lucide-forward',
                onClick: forward,
              },
            ],
          },
        ]
      : []),
    ...menuGroups.value,
  ])

  function reply(all = false) {
    const { email, doctype, name, user } = row()
    openEmail(doctype, name, replyDraft(email, user, all))
  }

  const forwarding = ref(false)

  // As editing a scheduled email does, a forward never goes over a draft: it would mix their attachments
  async function forward() {
    if (forwarding.value || isWriting()) return
    const { email, doctype, name } = row()
    let copies = []
    if (email.data.attachments?.length) {
      forwarding.value = true
      try {
        copies = await copyAttachments(email)
      } catch (error) {
        toast.error(
          error?.messages?.[0] || __('Could not copy the attachments'),
        )
        return
      } finally {
        forwarding.value = false
      }
      // a draft started while the copies were made keeps its place
      if (isWriting()) return copies.forEach(deleteFile)
    }
    openEmail(doctype, name, forwardDraft(email, copies))
  }

  function isWriting() {
    const { doctype, name } = row()
    if (!hasEmailDraft(doctype, name)) return false
    toast.error(__('Send or discard the email you are writing first'))
    return true
  }

  return reactive({
    replyable,
    menuGroups,
    contextGroups,
    forwarding,
    busy: scheduled.busy,
    reply,
    forward,
  })
}

// The writer deletes a File taken off the draft, so it gets copies, never the email's own
async function copyAttachments(email) {
  const { attachments, left_out } = await call(
    'crm.api.activity.copy_email_attachments',
    { name: email.data.name },
  )
  if (left_out.length) {
    toast.warning(__('Not attached: {0}', [left_out.join(', ')]))
  }
  return attachments
}

function deleteFile(file) {
  call('frappe.client.delete', { doctype: 'File', name: file.name }).catch(
    () => {},
  )
}
