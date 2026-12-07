<!-- A copy of @framework/ui's RecordEmailItem until CRM's frappe ships it: EmailItem with Reply and Reply all, which open the record's email writer. The row's own actions follow them. -->
<template>
  <EmailItem :email="email" :hide-subject="hideSubject">
    <template v-if="replyable || $slots.actions" #actions>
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
    </template>
  </EmailItem>
</template>

<script setup>
import { EmailItem } from '@framework/ui/components/ActivityTimeline'
import { openEmail, replyDraft } from '@framework/ui/components/Composer'
import { Button } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  email: { type: Object, required: true },
  /** The record the email belongs to: a reply opens its email writer. */
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  /** The session user's email address. */
  user: { type: String, required: true },
  hideSubject: { type: Boolean, default: false },
})

// not on an email still sending or waiting to go out
const replyable = computed(
  () => !props.email.pending && props.email.data.deliveryStatus !== 'Scheduled',
)

function reply(all = false) {
  openEmail(props.doctype, props.name, replyDraft(props.email, props.user, all))
}
</script>
