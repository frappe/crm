<!-- The card under an open contact row: only the primary email and mobile no, as the row already shows the name and role. Writes go through useContactFields, as on the Contact page. -->
<template>
  <div
    class="flex w-[var(--reka-popover-trigger-width)] flex-col p-1.5"
    :data-contact-card="contact.name"
  >
    <template v-if="contactDoc.doc">
      <ContactValueField
        v-for="line in lines"
        :key="line.kind"
        :kind="line.kind"
        :field="line.field"
        :canWrite="canWrite"
        :canAct="line.canAct"
        :expanded="openLine === line.kind"
        @update:expanded="(open) => (openLine = open ? line.kind : null)"
        @act="line.act"
      />
    </template>
    <div v-else class="flex flex-col gap-2 p-2.5">
      <Skeleton class="h-4 w-3/4 rounded" />
      <Skeleton class="h-4 w-1/2 rounded" />
    </div>
  </div>
</template>

<script setup>
import ContactValueField from '@/components/Contacts/ContactValueField.vue'
import { callEnabled } from '@/composables/telephony'
import { useContactFields } from '@/composables/useContactFields'
import { globalStore } from '@/stores/global'
import { getContactName, toContactDoc } from '@/utils/contactList'
import { Skeleton, call, toast } from 'frappe-ui'
import { computed, reactive, ref, watch } from 'vue'

const props = defineProps({
  /** A contact row; with `email_ids` and `phone_nos` it needs no load. */
  contact: { type: Object, required: true },
  canWrite: { type: Boolean, default: false },
  /** The record takes email, so an email can open its composer. */
  canEmail: { type: Boolean, default: false },
})

// `changed` after a write, so the owner can reload what follows the contact
const emit = defineEmits(['email', 'changed'])

const { makeCall } = globalStore()
const name = computed(() => getContactName(props.contact))

// shaped like the Contact document useContactFields edits
const contactDoc = reactive({ doc: null, reload })
watch(
  () => props.contact,
  (contact) => {
    const doc = toContactDoc(contact)
    if (doc) contactDoc.doc = doc
    else if (!contactDoc.doc) load()
  },
  { immediate: true, deep: true },
)

async function load() {
  try {
    contactDoc.doc = await call('frappe.client.get', {
      doctype: 'Contact',
      name: props.contact.name,
    })
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not load {0}', [name.value]))
  }
}

// a row that carries its values reloads through its owner
async function reload() {
  if (!toContactDoc(props.contact)) await load()
  emit('changed')
}

const transformField = useContactFields(contactDoc)
const openLine = ref(null)

const lines = computed(() => {
  if (!contactDoc.doc) return []
  return [
    {
      kind: 'email',
      field: transformField({ fieldname: 'email_id' }),
      canAct: props.canEmail,
      act: (email) => emit('email', email),
    },
    {
      kind: 'mobile',
      field: transformField({ fieldname: 'mobile_no' }),
      canAct: callEnabled.value,
      act: (number) => makeCall(number),
    },
  ]
})
</script>
