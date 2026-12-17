<template>
  <Dialog v-model:open="show" :title="title || __('Add mobile number')">
    <template #default>
      <FormControl
        ref="input"
        v-model="mobileNo"
        type="tel"
        :label="__('Mobile No')"
        :description="
          contact
            ? __('Added to the primary contact, {0}, as their mobile number.', [
                contact,
              ])
            : ''
        "
        placeholder="+1 415 555 0134"
        @keydown.enter="save"
      />
    </template>
    <template #actions>
      <div class="flex items-center justify-between gap-2">
        <ErrorMessage :message="error" />
        <Button
          variant="solid"
          :label="__('Save')"
          :disabled="!mobileNo.trim()"
          :loading="saving"
          @click="save"
        />
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import {
  isRecipientChangeRefusal,
  withRecipientConfirmation,
} from '@/utils/whatsappRecipient'
import { call, Dialog, ErrorMessage, FormControl } from 'frappe-ui'
import { nextTick, ref, watch } from 'vue'

const props = defineProps({
  // the record's `useDocument().document`
  document: { type: Object, required: true },
  // a Deal's primary contact: a deal copies its number from there on every save
  contact: { type: String, default: '' },
  title: { type: String, default: '' },
})

const emit = defineEmits(['saved'])

const show = defineModel({ type: Boolean })
const input = ref(null)
const mobileNo = ref('')
const saving = ref(false)
const error = ref('')

async function save() {
  const value = mobileNo.value.trim()
  if (!value || saving.value) return
  saving.value = true
  error.value = ''
  try {
    const saved = await (props.contact
      ? addToContact(value)
      : setOnRecord(value))
    // the user kept the number's WhatsApp chat where it is
    if (!saved) return
    show.value = false
    emit('saved')
  } catch (e) {
    error.value = e.messages?.[0] || e.message || __('Could not save')
  } finally {
    saving.value = false
  }
}

async function addToContact(value) {
  const contact = props.contact
  await call('crm.api.contact.add_email_or_phone', {
    contact,
    field: 'mobile_no',
    value,
  })
  return withRecipientConfirmation((confirm) =>
    call('crm.api.contact.set_primary_email_or_phone', {
      contact,
      field: 'mobile_no',
      value,
      ...confirm,
    }),
  )
}

function setOnRecord(value) {
  const doc = props.document.doc
  const previous = doc.mobile_no
  doc.mobile_no = value
  return new Promise((resolve, reject) =>
    props.document.save.submit(null, {
      onSuccess: () => resolve(true),
      onError: (e) => {
        doc.mobile_no = previous
        if (isRecipientChangeRefusal(e)) resolve(false)
        else reject(e)
      },
    }),
  )
}

watch(show, (open) => {
  if (!open) return
  mobileNo.value = ''
  error.value = ''
  nextTick(() => input.value?.$el?.querySelector('input')?.focus())
})
</script>
