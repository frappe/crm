<!-- A copy of @framework/ui's RecordEmailItem until CRM's frappe ships it: EmailItem with Reply, Reply all and Forward, which open the record's email writer, then the row's `menu` in a ⋯; a scheduled email has Send now, Edit and Delete there instead of the replies. Right-click opens all of them. Emits `changed` after a scheduled-email action. -->
<template>
  <ActionContextMenu :groups="actions.contextGroups" :title="__('Email')">
    <EmailItem :email="email" :hide-subject="hideSubject">
      <template
        v-if="actions.replyable || actions.menuGroups.length || $slots.actions"
        #actions
      >
        <template v-if="actions.replyable">
          <Button
            variant="ghost"
            icon="lucide-reply"
            :label="__('Reply')"
            :tooltip="__('Reply')"
            data-email-reply
            @click="actions.reply()"
          />
          <Button
            variant="ghost"
            icon="lucide-reply-all"
            :label="__('Reply all')"
            :tooltip="__('Reply all')"
            data-email-reply-all
            @click="actions.reply(true)"
          />
          <Button
            variant="ghost"
            icon="lucide-forward"
            :label="__('Forward')"
            :tooltip="__('Forward')"
            :loading="actions.forwarding"
            data-email-forward
            @click="actions.forward"
          />
        </template>
        <slot name="actions" :email="email" />
        <DropdownSheet
          v-if="actions.menuGroups.length"
          :options="menuOptions(actions.menuGroups)"
          :title="__('Email')"
          align="end"
        >
          <Button
            variant="ghost"
            icon="lucide-ellipsis"
            :label="__('Email actions')"
            :loading="busy || actions.busy"
            data-email-actions
          />
        </DropdownSheet>
      </template>
    </EmailItem>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { EmailItem } from '@framework/ui/components/ActivityTimeline'
import DropdownSheet from '@/components/DropdownSheet.vue'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import { Button } from 'frappe-ui'
import { useEmailActions } from './emailActions'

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

const actions = useEmailActions(
  () => props,
  () => emit('changed'),
)
</script>
