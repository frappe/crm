<!-- Follow up in a desktop record's quick actions: the button opens the follow-up popover. -->
<template>
  <FollowUpPopover
    :doctype="doctype"
    :docname="docname"
    :title="title"
    @created="reloadRecordActivities(doctype, docname)"
  >
    <Button
      variant="subtle"
      :icon="action.icon"
      :label="__(action.label)"
      :tooltip="__(action.label)"
    />
  </FollowUpPopover>
</template>

<script setup>
import FollowUpPopover from '@/components/FollowUp/FollowUpPopover.vue'
import { reloadRecordActivities } from '@/data/recordActivities'
import { Button } from 'frappe-ui'

// the page also passes doc and action
defineOptions({ inheritAttrs: false })

defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  action: { type: Object, required: true },
  /** The task's title when the note is left empty. */
  title: { type: String, required: true },
})
</script>
