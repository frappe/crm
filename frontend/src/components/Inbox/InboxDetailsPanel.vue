<!-- The Inbox's details panel on a computer, right of the reading pane: 320px wide, dragged between 280 and 480 and kept so. A header at the pane header's height with the record's kind, then ghost icon actions (Call, New task, New note, ⋯ with Edit fields and Open), over InboxDetails. The pane header's next step stays the screen's one solid button. -->
<template>
  <Resizer
    side="right"
    :defaultWidth="320"
    :minWidth="280"
    :maxWidth="480"
    storageKey="inboxPanelWidth"
    class="flex h-full shrink-0 flex-col border-l border-outline-gray-1"
  >
    <div class="flex h-full min-h-0 flex-col">
      <!-- the pane header's height, so their lines meet -->
      <div
        class="box-content flex h-10.5 shrink-0 items-center gap-1 border-b border-outline-gray-1 px-4"
      >
        <h2 class="min-w-0 truncate text-lg font-semibold text-ink-gray-9">
          {{ isDeal ? __('Deal') : __('Lead') }}
        </h2>
        <div class="ml-auto flex shrink-0 items-center gap-1">
          <Button
            v-for="action in actions"
            :key="action.label"
            variant="ghost"
            :icon="action.icon"
            :label="action.label"
            :tooltip="action.label"
            @click="action.onClick"
          />
          <Dropdown :options="menu" placement="right">
            <Button
              variant="ghost"
              icon="lucide-ellipsis"
              :label="__('More Options')"
            />
          </Dropdown>
        </div>
      </div>
      <ScrollArea class="min-h-0 flex-1">
        <InboxDetails :record="record" />
      </ScrollArea>
    </div>
  </Resizer>
</template>

<script setup>
import { customizeRequest } from '@/components/CustomizeDialog/customizeDialog'
import { parseCustomizeHash } from '@/components/CustomizeDialog/customizeHash'
import InboxDetails from '@/components/Inbox/InboxDetails.vue'
import Resizer from '@/components/Resizer.vue'
import {
  openInboxPanelCustomize,
  useCanEditInboxFields,
} from '@/composables/inboxDetails'
import { callEnabled } from '@/composables/telephony'
import { useDocument } from '@/data/document'
import { hasCreatePermission } from '@/data/permission'
import { openActivityForm } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import { itemRoute } from '@/utils/inbox'
import { Button, Dropdown, ScrollArea, toast } from 'frappe-ui'
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const props = defineProps({
  /** The open `get_items` row: a lead's or a deal's. */
  item: { type: Object, required: true },
})

const route = useRoute()
const router = useRouter()
const { makeCall } = globalStore()
const record = {
  doctype: props.item.reference_doctype,
  name: props.item.reference_name,
}
const isDeal = record.doctype === 'CRM Deal'
const { document } = useDocument(record.doctype, record.name)
const canEditFields = useCanEditInboxFields()

const actions = computed(() =>
  [
    callEnabled.value &&
      document.doc?.mobile_no && {
        label: __('Call'),
        icon: 'lucide-phone',
        onClick: () => makeCall(document.doc.mobile_no),
      },
    hasCreatePermission('CRM Task') && {
      label: __('New task'),
      icon: 'lucide-square-check',
      onClick: () => openActivityForm('task', record.doctype, record.name),
    },
    hasCreatePermission('FCRM Note') && {
      label: __('New note'),
      icon: 'lucide-notebook-pen',
      onClick: () => openActivityForm('note', record.doctype, record.name),
    },
  ].filter(Boolean),
)

const menu = computed(() =>
  [
    canEditFields() && {
      label: __('Customize panel'),
      icon: 'lucide-layout-panel-left',
      onClick: () => openInboxPanelCustomize(record, document.doc),
    },
    {
      label: isDeal ? __('Open deal') : __('Open lead'),
      icon: 'lucide-external-link',
      onClick: () => router.push(itemRoute(props.item)),
    },
  ].filter(Boolean),
)

// a link or a reload with "#customize/inbox-panel" opens the dialog once the
// record is in; one who cannot edit fields gets the Inbox and a toast
watch(
  () => Boolean(document.doc) && parseCustomizeHash(route.hash)?.part,
  (part) => {
    if (part !== 'Inbox Panel' || customizeRequest.value) return
    if (canEditFields()) return openInboxPanelCustomize(record, document.doc)
    toast.error(__('You cannot edit the fields of the Inbox panel'))
    router.replace({ query: route.query, hash: '' })
  },
  { immediate: true },
)
</script>
