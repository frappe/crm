<!-- CRM's one email writer, for a list row and the record page alike, with CRM's subject, sender accounts, signature and contact search. -->
<template>
  <EmailComposerHost
    :subject="getWriterSubject"
    :senders="getSenders"
    :signature="getSignature"
    :user="getWriter"
    :searchRecipients="searchRecipients"
    :openRecord="openRecord"
    :viewSent="viewSent"
    :onSent="onSent"
  />
</template>

<script setup>
import {
  getWriterSubject,
  loadUserEmailSubjects,
} from '@/composables/emailSubject'
import { getSenders, notifyEmailSent } from '@/composables/recordEmail'
import { usersStore } from '@/stores/users'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { EmailComposerHost } from '@framework/ui/components/Composer'
import { useTelemetry } from '@framework/ui/telemetry'
import { call } from 'frappe-ui'
import { useRouter } from 'vue-router'

const router = useRouter()
const { getUser } = usersStore()
const { capture } = useTelemetry()

loadUserEmailSubjects()

async function getSignature() {
  const signature = await call('crm.api.get_user_signature')
  return signature ? signature.replace(/\n/g, '<br>') : ''
}

function getWriter() {
  const { name, full_name, user_image } = getUser()
  return { name, full_name, user_image }
}

async function searchRecipients(txt) {
  const contacts = await call('crm.api.contact.search_emails', { txt })
  return (contacts || []).map(([fullName, email, name]) => ({
    email,
    label: fullName || name || email,
  }))
}

function openRecord(doctype, name) {
  router.push(getDoctypeRoute(doctype, name))
}

function viewSent(doctype, name) {
  router.push({ ...getDoctypeRoute(doctype, name), hash: '#emails' })
}

function onSent(sent) {
  capture(sent.sendAfter ? 'email_scheduled' : 'email_sent', {
    doctype: sent.doctype,
  })
  notifyEmailSent(sent)
}
</script>
