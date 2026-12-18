<!-- The record a dialog record's address opens (utils/recordDialog), over the page under it. -->
<template>
  <DoctypeModal
    v-if="request"
    :key="request.path"
    v-model="open"
    routed
    :pageLoad="Boolean(request.pageLoad)"
    :doctype="request.doctype"
    :docname="request.name"
    :doctypeTitle="getDoctypeNoun(request.doctype)"
    :standard="Boolean(request.standard)"
    :openStandard="() => openStandardRecordDialog(router, request)"
  />
</template>

<script setup>
import DoctypeModal from '@/components/Modals/DoctypeModal.vue'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import {
  closeRecordDialog,
  openStandardRecordDialog,
  recordDialog,
} from '@/utils/recordDialog'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const request = recordDialog

const open = computed({
  get: () => Boolean(request.value),
  set: (value) => value || closeRecordDialog(router, request.value),
})
</script>
