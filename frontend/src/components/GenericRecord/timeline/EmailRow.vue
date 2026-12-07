<!-- An email with the old Lead and Deal pages' actions: Reply, Reply all and a follow-up menu, or, while it waits to go out, Send now, Edit and Delete. -->
<template>
  <RecordEmailItem
    :email="activity"
    :doctype="record.doctype"
    :name="record.name"
    :user="getUser().email"
  >
    <template v-if="!activity.pending" #actions>
      <DropdownSheet
        :options="scheduled ? scheduledActions : emailActions"
        :title="scheduled ? __('Scheduled email') : __('Email actions')"
        align="end"
      >
        <Button
          variant="ghost"
          icon="lucide-ellipsis"
          :label="
            scheduled ? __('Scheduled email actions') : __('Email actions')
          "
          :loading="busy"
        />
      </DropdownSheet>
    </template>
  </RecordEmailItem>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import RecordEmailItem from '@/components/GenericRecord/timeline/RecordEmailItem.vue'
import { openFollowUpForm, useAddFollowUp } from '@/composables/followUp'
import { usersStore } from '@/stores/users'
import { createDialog } from '@/utils/dialogs'
import { followUpPresets } from '@/utils/task'
import { hasEmailDraft, openEmail } from '@framework/ui/components/Composer'
import { Button, call, dayjsLocal, toast } from 'frappe-ui'
import { computed, inject, ref } from 'vue'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const emit = defineEmits(['changed'])

const record = inject('timelineRecord')
const { getUser } = usersStore()
const { addFollowUp, recordCreated } = useAddFollowUp('email')

const email = computed(() => props.activity.data)
const scheduled = computed(() => email.value.deliveryStatus === 'Scheduled')
const busy = ref(false)

const emailActions = computed(() => [
  {
    group: __('Follow up in'),
    options: followUpPresets().map((preset) => ({
      label: preset.label,
      icon: 'lucide-calendar-clock',
      onClick: () => followUp(preset.date),
    })),
  },
  {
    group: __('More'),
    hideLabel: true,
    options: [
      {
        label: __('Follow up with more options…'),
        icon: 'lucide-list-plus',
        onClick: () =>
          openFollowUpForm({
            ...followUpFields(),
            afterInsert: () => {
              recordCreated(record.value.doctype)
              emit('changed')
            },
          }),
      },
    ],
  },
])

function followUpFields() {
  return {
    doctype: record.value.doctype,
    docname: record.value.name,
    title: __('Follow up on: {0}', [email.value.subject]),
  }
}

async function followUp(dueDate) {
  try {
    await addFollowUp({ ...followUpFields(), dueDate })
    emit('changed')
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not add the follow-up'))
  }
}

const scheduledActions = [
  { label: __('Send now'), icon: 'lucide-send', onClick: sendNow },
  { label: __('Edit'), icon: 'lucide-pencil', onClick: edit },
  {
    label: __('Delete'),
    icon: 'lucide-trash-2',
    theme: 'red',
    onClick: deleteScheduled,
  },
]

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
    const result = await call(method, { name: email.value.name })
    toast.success(success)
    emit('changed')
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
    filters: email.value.name,
    fieldname: 'send_after',
  })
  confirm({
    title: __('Send now?'),
    message: __('It will be sent right away instead of on {0}.', [
      dayjsLocal(send_after).format('ddd, D MMM, h:mm A'),
    ]),
    label: __('Send now'),
    onConfirm: () =>
      run(
        'crm.api.email.send_scheduled_email_now',
        __('Email sent'),
        __('Failed to send email'),
      ),
  })
}

// editing moves the email back into the writer, so it must not overwrite a draft
async function edit() {
  const { doctype, name } = record.value
  if (hasEmailDraft(doctype, name)) {
    toast.error(__('Send or discard the email you are writing first'))
    return
  }
  const draft = await run(
    'crm.api.email.cancel_scheduled_email',
    __('Moved to the composer. Schedule it again when ready.'),
    __('Failed to edit scheduled email'),
  )
  if (!draft) return
  openEmail(doctype, name, {
    to: draft.recipients || [],
    cc: draft.cc || [],
    bcc: draft.bcc || [],
    subject: draft.subject || '',
    content: draft.content || '',
    inReplyTo: draft.in_reply_to || undefined,
    attachments: draft.attachments,
  })
}

function deleteScheduled() {
  confirm({
    title: __('Delete scheduled email?'),
    message: __("It won't be sent. This can't be undone."),
    label: __('Delete'),
    theme: 'red',
    onConfirm: () =>
      run(
        'crm.api.email.cancel_scheduled_email',
        __('Scheduled email deleted'),
        __('Failed to delete scheduled email'),
      ),
  })
}
</script>
