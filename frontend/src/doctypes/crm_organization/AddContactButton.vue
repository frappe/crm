<!-- The Organization header's Add Contact: links an existing contact to this
     organization, or creates one; `Contact.company_name` is the only tie. -->
<template>
  <Link
    value=""
    doctype="Contact"
    :filters="{ company_name: ['!=', docname] }"
    :onCreate="createContact"
    @change="addContact"
  >
    <template #target="{ togglePopover }">
      <Button
        :label="__('Add Contact')"
        iconLeft="lucide-plus"
        @click="togglePopover()"
      />
    </template>
  </Link>
  <ContactModal
    v-if="showContactModal"
    v-model="showContactModal"
    :contact="newContact"
    :options="{ redirect: false, afterInsert: () => emit('reload') }"
  />
</template>

<script setup>
import Link from '@/components/Controls/Link.vue'
import ContactModal from '@/components/Modals/ContactModal.vue'
import { call, toast } from 'frappe-ui'
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  docname: { type: String, required: true },
})

const emit = defineEmits(['reload'])

const showContactModal = ref(false)
const newContact = ref({})

function createContact(value, close) {
  newContact.value = { first_name: value, company_name: props.docname }
  showContactModal.value = true
  close()
}

async function addContact(contact) {
  if (!contact) return
  await call('frappe.client.set_value', {
    doctype: 'Contact',
    name: contact,
    fieldname: 'company_name',
    value: props.docname,
  })
  emit('reload')
  toast.success(__('Contact added to {0}', [props.docname]))
}
</script>
