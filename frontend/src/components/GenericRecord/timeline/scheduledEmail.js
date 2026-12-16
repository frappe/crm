// A copy of @framework/ui's ActivityTimeline/scheduledEmail until CRM's frappe ships it; it calls CRM's own APIs.
import { createDialog } from '@/utils/dialogs'
import { hasEmailDraft, openEmail } from '@framework/ui/components/Composer'
import { call, dayjsLocal, toast } from 'frappe-ui'
import { computed, ref } from 'vue'

/** Send now, Edit and Delete for a scheduled email (`row`: a ref of { email, doctype, name }); the server lets only the user who scheduled it. `changed` runs after each. */
export function useScheduledEmailActions(row, changed) {
  const busy = ref(false)

  const groups = computed(() =>
    row.value.email.data.deliveryStatus === 'Scheduled' &&
    !row.value.email.pending
      ? [
          {
            items: [
              { label: __('Send now'), icon: 'lucide-send', onClick: sendNow },
              { label: __('Edit'), icon: 'lucide-pencil', onClick: edit },
              {
                label: __('Delete'),
                icon: 'lucide-trash-2',
                theme: 'red',
                onClick: remove,
              },
            ],
          },
        ]
      : [],
  )

  function confirm({ title, message, label, theme = 'gray', onConfirm }) {
    createDialog({
      title,
      message,
      actions: [
        {
          label,
          theme,
          variant: 'solid',
          onClick: ({ close }) => {
            close()
            onConfirm()
          },
        },
      ],
    })
  }

  async function run(method, success, failure) {
    busy.value = true
    try {
      const result = await call(method, { name: row.value.email.data.name })
      toast.success(success)
      changed()
      return result
    } catch (error) {
      toast.error(error?.messages?.[0] || failure)
    } finally {
      busy.value = false
    }
  }

  async function sendNow() {
    // the feed's rows do not carry the time it is scheduled for
    const { send_after } = await call('frappe.client.get_value', {
      doctype: 'Communication',
      filters: row.value.email.data.name,
      fieldname: 'send_after',
    }).catch(() => ({}))
    if (!send_after) {
      toast.error(__('This email is no longer scheduled'))
      changed()
      return
    }
    confirm({
      title: __('Send now?'),
      message: __('It will be sent right away instead of on {0}.', [
        dayjsLocal(send_after).format('ddd, D MMM, h:mm A'),
      ]),
      label: __('Send now'),
      onConfirm: () =>
        run(
          'crm.api.activity.send_scheduled_email_now',
          __('Email sent'),
          __('Failed to send email'),
        ),
    })
  }

  // editing moves the email back into the writer, so it must not overwrite a draft
  async function edit() {
    const { doctype, name } = row.value
    if (hasEmailDraft(doctype, name)) {
      toast.error(__('Send or discard the email you are writing first'))
      return
    }
    const draft = await run(
      'crm.api.activity.cancel_scheduled_email',
      __('Moved to the writer. Schedule it again when ready.'),
      __('Failed to edit scheduled email'),
    )
    if (!draft) return
    openEmail(doctype, name, {
      to: draft.recipients || '',
      cc: draft.cc || '',
      bcc: draft.bcc || '',
      subject: draft.subject || '',
      content: draft.content || '',
      inReplyTo: draft.in_reply_to || undefined,
      attachments: draft.attachments || [],
    })
  }

  function remove() {
    confirm({
      title: __('Delete scheduled email?'),
      message: __("It won't be sent. This can't be undone."),
      label: __('Delete'),
      theme: 'red',
      onConfirm: () =>
        run(
          'crm.api.activity.cancel_scheduled_email',
          __('Scheduled email deleted'),
          __('Failed to delete scheduled email'),
        ),
    })
  }

  return { groups, busy }
}
