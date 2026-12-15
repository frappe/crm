<!-- CRM's one email writer, for a list row and the record page alike, with CRM's subject, sender accounts, signature, contact search, unsubscribed check, template form and emoji picker. The writer sends its own telemetry. -->
<template>
  <EmailComposerHost
    :subject="getWriterSubject"
    :senders="getSenders"
    :signature="getSignature"
    :user="getWriter"
    :searchRecipients="searchRecipients"
    :unsubscribed="getUnsubscribedEmails"
    :createTemplate="createTemplate"
    :openRecord="openRecord"
    :viewSent="viewSent"
    :onSent="notifyEmailSent"
  >
    <template #emoji="{ insert }">
      <IconPicker :modelValue="''" @update:modelValue="insert">
        <Button
          :tooltip="__('Insert Emoji')"
          :icon="SmileIcon"
          variant="ghost"
        />
      </IconPicker>
    </template>
  </EmailComposerHost>
</template>

<script setup>
import IconPicker from '@/components/IconPicker.vue'
import SmileIcon from '@/components/Icons/SmileIcon.vue'
import {
  getWriterSubject,
  loadUserEmailSubjects,
} from '@/composables/emailSubject'
import { importOldEmailDrafts } from '@/composables/oldEmailDrafts'
import { isPhone, useBackClose } from '@/composables/phone'
import {
  getSenders,
  getUnsubscribedEmails,
  notifyEmailSent,
} from '@/composables/recordEmail'
import { openSettings } from '@/composables/settings'
import { useBroadcast } from '@/composables/useBroadcast'
import { usersStore } from '@/stores/users'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import {
  closeEmail,
  EmailComposerHost,
  emailWriterState,
} from '@framework/ui/components/Composer'
import { frappeRequest } from 'frappe-ui'
import { watch } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const { getUser } = usersStore()
const { send } = useBroadcast()

loadUserEmailSubjects()

// the old writer keyed its drafts by the user's email; an import removes them
watch(
  () => getUser().email,
  (email) => email && importDrafts(email),
  { immediate: true },
)

// Back closes the writer's sheet on a phone, as it closes the page's other sheets; the draft stays
useBackClose(() => isPhone.value && emailWriterState.open, closeEmail)

// blocked storage or a failed signature read leaves the old keys for the next load
function importDrafts(email) {
  importOldEmailDrafts(email, {
    doctypes: Object.values(window.doctype_slugs || {}),
    loadSignature: loadUserSignature,
  }).catch((error) => console.warn('Old email drafts stay:', error))
}

function loadUserSignature() {
  return frappeRequest({
    url: '/api/method/crm.api.activity.ui.get_user_signature',
    method: 'GET',
  })
}

// the writer docs ask for an empty paragraph first, where the user writes; the server's leading break was that line
async function getSignature() {
  const signature = await loadUserSignature()
  if (!signature) return ''
  return `<p></p>${signature.replace(/^<br>/, '').replace(/\n/g, '<br>')}`
}

function getWriter() {
  const { name, full_name, user_image } = getUser()
  return { name, full_name, user_image }
}

async function searchRecipients(txt) {
  const contacts = await frappeRequest({
    url: '/api/method/crm.api.contact.ui.search_emails',
    method: 'GET',
    params: { txt },
  })
  return (contacts || []).map(([fullName, email, name]) => ({
    email,
    label: fullName || name || email,
  }))
}

// the template picker's Create, as the old writer's template modal does
function createTemplate(doctype) {
  openSettings('email-templates')
  send('email_template_page', {
    page: 'new-template',
    reference_doctype: doctype,
  })
}

function openRecord(doctype, name) {
  router.push(getDoctypeRoute(doctype, name))
}

function viewSent(doctype, name) {
  router.push({ ...getDoctypeRoute(doctype, name), hash: '#emails' })
}
</script>
