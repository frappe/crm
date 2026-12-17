<!-- A phone deal's Contacts tab: a row per contact with call and email at hand. A tap opens the contact; ⋯ sets it as primary or removes it from the deal, in a sheet. The tab's + adds one (AddContactSheet). -->
<template>
  <div class="-mx-4 -my-3 flex flex-1 flex-col pb-10">
    <div
      v-if="!contacts.data && contacts.loading"
      class="grid place-items-center py-10"
    >
      <LoadingIndicator class="size-5 text-ink-gray-5" />
    </div>
    <EmptyState
      v-else-if="!rows.length"
      inline
      name="Contacts"
      :title="__('No contacts yet')"
      :description="__('People you add to this deal show up here.')"
      icon="lucide-users"
    />
    <div
      v-else
      class="flex flex-col divide-y divide-outline-gray-1 border-b border-outline-gray-1"
    >
      <div
        v-for="contact in rows"
        :key="contact.name"
        class="flex min-h-14 items-center gap-1 pe-2"
      >
        <RouterLink
          :to="getDoctypeRoute('Contact', contact.name)"
          class="flex min-w-0 flex-1 items-center gap-3 py-2 ps-4"
        >
          <Avatar
            size="xl"
            :label="getContactName(contact)"
            :image="contact.image"
          />
          <span class="flex min-w-0 flex-col gap-0.5">
            <span class="flex min-w-0 items-center gap-2">
              <span class="truncate text-base font-medium text-ink-gray-9">
                {{ getContactName(contact) }}
              </span>
              <Badge
                v-if="contact.is_primary"
                class="shrink-0"
                variant="outline"
                theme="green"
                size="sm"
                :label="__('Primary')"
              />
            </span>
            <span
              v-if="contact.designation"
              class="truncate text-sm text-ink-gray-5"
            >
              {{ contact.designation }}
            </span>
          </span>
        </RouterLink>
        <Button
          v-if="callEnabled"
          variant="ghost"
          size="md"
          icon="lucide-phone"
          :label="__('Call {0}', [getContactName(contact)])"
          :disabled="!contact.mobile_no"
          @click="makeCall(contact.mobile_no)"
        />
        <Button
          v-if="writeRecordEmail"
          variant="ghost"
          size="md"
          icon="lucide-mail"
          :label="__('Email {0}', [getContactName(contact)])"
          :disabled="!contact.email"
          @click="writeRecordEmail(contact.email)"
        />
        <DropdownSheet
          :options="getMenu(contact)"
          :title="getContactName(contact)"
        >
          <Button
            variant="ghost"
            size="md"
            icon="lucide-ellipsis"
            :label="__('More actions for {0}', [getContactName(contact)])"
          />
        </DropdownSheet>
      </div>
    </div>
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import { useDealContacts } from '@/composables/dealContacts'
import { callEnabled } from '@/composables/telephony'
import { globalStore } from '@/stores/global'
import { getContactName } from '@/utils/contactList'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Avatar, Badge, Button, LoadingIndicator } from 'frappe-ui'
import { computed, inject } from 'vue'
import { RouterLink } from 'vue-router'

// the page also passes doctype, doc, tab and section
defineOptions({ inheritAttrs: false })

const props = defineProps({
  docname: { type: String, required: true },
})

const { makeCall } = globalStore()
// the page's email composer, opened to a contact's address
const writeRecordEmail = inject('writeRecordEmail', null)

const { contacts, remove, setPrimary } = useDealContacts(props.docname)
const rows = computed(() => contacts.data || [])

// two groups, so Remove stands apart
function getMenu(contact) {
  return [
    {
      group: '',
      options: [
        !contact.is_primary && {
          label: __('Set as primary'),
          icon: 'lucide-star',
          onClick: () => setPrimary(contact.name),
        },
      ],
    },
    {
      group: '',
      options: [
        {
          label: __('Remove from deal'),
          icon: 'lucide-user-minus',
          theme: 'red',
          onClick: () => remove(contact.name),
        },
      ],
    },
  ]
}
</script>
