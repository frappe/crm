<!-- A copy of @framework/ui's RecordEmailItem until CRM's frappe ships it: EmailItem with Reply and Reply all, which open the record's email writer, then the row's `menu` in a ⋯. Right-click opens all of them. -->
<template>
  <ActionContextMenu :groups="contextGroups">
    <EmailItem :email="email" :hide-subject="hideSubject">
      <template v-if="replyable || menu.length || $slots.actions" #actions>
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
        </template>
        <slot name="actions" :email="email" />
        <DropdownSheet
          v-if="menu.length"
          :options="menuOptions(menu)"
          :title="__('Email')"
          align="end"
        >
          <Button
            variant="ghost"
            icon="lucide-ellipsis"
            :label="__('Email actions')"
            :loading="busy"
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
import { openEmail, replyDraft } from '@framework/ui/components/Composer'
import { Button } from 'frappe-ui'
import { computed } from 'vue'
import ActionContextMenu from './ActionContextMenu.vue'
import { menuOptions } from './rowMenu'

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

// not on an email still sending or waiting to go out
const replyable = computed(
  () => !props.email.pending && props.email.data.deliveryStatus !== 'Scheduled',
)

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
          ],
        },
      ]
    : []),
  ...props.menu,
])

function reply(all = false) {
  openEmail(props.doctype, props.name, replyDraft(props.email, props.user, all))
}
</script>
