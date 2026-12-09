<!-- The record a dialog record's address opens (utils/recordDialog), over the page under it.
     A call log keeps its call details dialog for now. -->
<template>
  <template v-if="request">
    <CallLogDetailModal
      v-if="request.doctype === 'CRM Call Log'"
      :key="request.path"
      v-model="open"
      v-model:callLog="callLog"
    />
    <DoctypeModal
      v-else
      :key="request.path"
      v-model="open"
      routed
      :doctype="request.doctype"
      :docname="request.name"
      :doctypeTitle="getDoctypeNoun(request.doctype)"
    />
  </template>
</template>

<script setup>
import DoctypeModal from '@/components/Modals/DoctypeModal.vue'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { closeRecordDialog, recordDialog } from '@/utils/recordDialog'
import { createResource } from 'frappe-ui'
import { computed, defineAsyncComponent, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'

// loaded when a call log opens: its helpers translate as they load
const CallLogDetailModal = defineAsyncComponent(
  () => import('@/components/Modals/CallLogDetailModal.vue'),
)

const router = useRouter()
const request = recordDialog

const open = computed({
  get: () => Boolean(request.value),
  set: (value) => value || closeRecordDialog(router, request.value),
})

const callLog = shallowRef(null)
watch(
  request,
  (shown) => {
    if (shown?.doctype !== 'CRM Call Log') return
    callLog.value = createResource({
      url: 'crm.fcrm.doctype.crm_call_log.crm_call_log.get_call_log',
      params: { name: shown.name },
      cache: ['call_log', shown.name],
      auto: true,
    })
  },
  { immediate: true },
)
</script>
