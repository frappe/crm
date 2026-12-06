<!-- A phone's Convert to deal: ConvertToDealModal's organization, contact and deal fields in a bottom sheet. -->
<template>
  <BottomSheet v-model:open="show" :title="__('Convert to deal')">
    <div class="flex flex-col gap-5 px-4 pt-1">
      <div
        v-for="choice in choices"
        :key="choice.doctype"
        class="flex flex-col gap-2"
      >
        <div class="flex items-center gap-2 text-sm text-ink-gray-5">
          <component :is="choice.icon" class="size-4" />
          {{ choice.label }}
        </div>
        <Switch v-model="choice.checked.value" :label="__('Choose Existing')" />
        <SheetPicker
          v-if="choice.checked.value"
          v-model="choice.value.value"
          :doctype="choice.doctype"
          :sheet-title="choice.label"
          :placeholder="choice.placeholder"
          full-height
        />
        <p v-else class="text-p-sm text-ink-gray-5">{{ choice.newText }}</p>
      </div>
      <FieldLayout
        v-if="dealTabs.data?.length"
        class="border-t border-outline-gray-1 pt-5"
        :tabs="dealTabs.data"
        :data="deal.doc"
        doctype="CRM Deal"
      />
      <ErrorMessage :message="error" />
    </div>
    <!-- pinned under a long list of required fields -->
    <div class="sticky bottom-0 flex flex-col gap-2 bg-surface-base px-4 pb-8 pt-4">
      <Button
        size="lg"
        variant="solid"
        :label="__('Convert')"
        @click="convertToDeal"
      />
      <Button size="lg" :label="__('Cancel')" @click="show = false" />
    </div>
  </BottomSheet>
</template>

<script setup>
import SheetPicker from '@/components/Controls/SheetPicker.vue'
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import ContactsIcon from '@/components/Icons/ContactsIcon.vue'
import OrganizationsIcon from '@/components/Icons/OrganizationsIcon.vue'
import { useConvertToDeal } from '@/composables/convertToDeal'
import { useBackClose } from '@/composables/phone'
import { BottomSheet, Button, ErrorMessage, Switch } from 'frappe-ui'

const props = defineProps({
  lead: { type: Object, required: true },
})

const show = defineModel({ type: Boolean })

useBackClose(
  () => show.value,
  () => (show.value = false),
)

const {
  existingContactChecked,
  existingOrganizationChecked,
  existingContact,
  existingOrganization,
  error,
  deal,
  dealTabs,
  convertToDeal,
} = useConvertToDeal(props.lead, () => (show.value = false))

const choices = [
  {
    doctype: 'CRM Organization',
    label: __('Organization'),
    icon: OrganizationsIcon,
    checked: existingOrganizationChecked,
    value: existingOrganization,
    placeholder: __('Choose an organization'),
    newText: __(
      'New organization will be created based on the data in details section',
    ),
  },
  {
    doctype: 'Contact',
    label: __('Contact'),
    icon: ContactsIcon,
    checked: existingContactChecked,
    value: existingContact,
    placeholder: __('Choose a contact'),
    newText: __("New contact will be created based on the person's details"),
  },
]
</script>
