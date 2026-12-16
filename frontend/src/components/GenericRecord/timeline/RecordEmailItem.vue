<!-- A copy of @framework/ui's RecordEmailItem until CRM's frappe ships it: EmailItem with Reply, Reply all and Forward, which open the record's email writer, then the row's `menu` in a ⋯; a scheduled email has Send now, Edit and Delete there instead of the replies. Right-click opens all of them. Emits `changed` after a scheduled-email action. -->
<template>
  <ActionContextMenu :groups="contextGroups" :title="__('Email')">
    <EmailItem :email="email" :hide-subject="hideSubject">
      <template
        v-if="replyable || menuGroups.length || $slots.actions"
        #actions
      >
        <template v-if="replyable">
          <Button
            variant="ghost"
            icon="lucide-reply"
            :label="__('Reply')"
            :tooltip="__('Reply')"
            data-email-reply
            @click="reply()"
          />
          <Button
            variant="ghost"
            icon="lucide-reply-all"
            :label="__('Reply all')"
            :tooltip="__('Reply all')"
            data-email-reply-all
            @click="reply(true)"
          />
          <Button
            variant="ghost"
            icon="lucide-forward"
            :label="__('Forward')"
            :tooltip="__('Forward')"
            :loading="forwarding"
            data-email-forward
            @click="forward"
          />
        </template>
        <slot name="actions" :email="email" />
        <DropdownSheet
          v-if="menuGroups.length"
          :options="menuOptions(menuGroups)"
          :title="__('Email')"
          align="end"
        >
          <Button
            variant="ghost"
            icon="lucide-ellipsis"
            :label="__('Email actions')"
            :loading="busy || scheduled.busy.value"
            data-email-actions
          />
        </DropdownSheet>
      </template>
    </EmailItem>
  </ActionContextMenu>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import { EmailItem } from '@framework/ui/components/ActivityTimeline'
import {
  hasEmailDraft,
  openEmail,
  replyDraft,
} from '@framework/ui/components/Composer'
import { Button, call, toast } from 'frappe-ui'
import { computed, ref } from 'vue'
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import { forwardDraft } from './forwardDraft'
import { useScheduledEmailActions } from './scheduledEmail'

const props = defineProps({
  email: { type: Object, required: true },
  /** The record the email belongs to: a reply opens its email writer. */
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  /** The session user's email address. */
  user: { type: String, required: true },
  hideSubject: { type: Boolean, default: false },
  /** The row's own actions, [{ label?, items: [{ label, icon?, theme?, onClick }] }]: a ⋯ after the replies, and in the right-click menu. */
  menu: { type: Array, default: () => [] },
  /** The ⋯ spins while the row's action runs. */
  busy: { type: Boolean, default: false },
})

const emit = defineEmits(['changed'])

// not on an email still sending or waiting to go out
const replyable = computed(
  () => !props.email.pending && props.email.data.deliveryStatus !== 'Scheduled',
)

const scheduled = useScheduledEmailActions(
  computed(() => ({
    email: props.email,
    doctype: props.doctype,
    name: props.name,
  })),
  () => emit('changed'),
)
const menuGroups = computed(() => [...scheduled.groups.value, ...props.menu])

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
  openEmail(props.doctype, props.name, replyDraft(props.email, props.user, all))
}

const forwarding = ref(false)

// As editing a scheduled email does, a forward never goes over a draft: it would mix their attachments
async function forward() {
  if (forwarding.value || isWriting()) return
  let copies = []
  if (props.email.data.attachments?.length) {
    forwarding.value = true
    try {
      copies = await copyAttachments()
    } catch (error) {
      toast.error(error?.messages?.[0] || __('Could not copy the attachments'))
      return
    } finally {
      forwarding.value = false
    }
    // a draft started while the copies were made keeps its place
    if (isWriting()) return copies.forEach(deleteFile)
  }
  openEmail(props.doctype, props.name, forwardDraft(props.email, copies))
}

function isWriting() {
  if (!hasEmailDraft(props.doctype, props.name)) return false
  toast.error(__('Send or discard the email you are writing first'))
  return true
}

// The writer deletes a File taken off the draft, so it gets copies, never the email's own
async function copyAttachments() {
  const { attachments, left_out } = await call(
    'crm.api.activity.copy_email_attachments',
    { name: props.email.data.name },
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
</script>
