<template>
  <SheetDialog v-model:open="show" :title="__('Add Existing User')">
    <div>
      <div class="flex gap-1 border rounded-4 mb-4 p-2 text-ink-gray-5">
        <span class="lucide-info size-3.5 mt-0.5" aria-hidden="true" />
        <p class="text-p-sm">
          {{
            __(
              'Add existing system users to this CRM. Assign them a role to grant access with their current credentials.',
            )
          }}
        </p>
      </div>

      <label class="block text-xs text-ink-gray-5 mb-1.5">
        {{ __('Users') }}
      </label>

      <div
        class="p-2 group bg-surface-gray-2 hover:bg-surface-gray-3 rounded-4"
      >
        <EmailMultiSelect
          v-if="users?.data?.crmUsers?.length"
          v-model="newUsers"
          class="flex-1"
          inputClass="!bg-surface-gray-2 hover:!bg-surface-gray-3 group-hover:!bg-surface-gray-3"
          :placeholder="__('john@doe.com')"
          :validate="validateEmail"
          :fetchUsers="true"
          :existingEmails="excludedEmails"
          :error-message="
            (value) => __('{0} is an invalid email address', [value])
          "
          :emptyPlaceholder="__('No Users Found')"
        />
      </div>
      <Select
        v-model="role"
        class="mt-4 w-full"
        :label="__('Role')"
        :options="roleOptions"
        :description="description"
      />
    </div>
    <template #actions>
      <div class="flex justify-end gap-2">
        <Button
          class="w-full sm:w-auto"
          variant="solid"
          :label="__('Add')"
          :disabled="!newUsers.length"
          :loading="addNewUser.loading"
          @click="addNewUser.submit()"
        />
      </div>
    </template>
  </SheetDialog>
</template>

<script setup>
import EmailMultiSelect from '@/components/Controls/EmailMultiSelect.vue'
import Select from '@/components/Controls/Select.vue'
import SheetDialog from '@/components/SheetDialog.vue'
import { validateEmail } from '@/utils'
import { usersStore } from '@/stores/users'
import { createResource, toast } from 'frappe-ui'
import { storeToRefs } from 'pinia'
import { ref, computed } from 'vue'

const store = usersStore()
const { users, isAdmin, isCrmUser } = store
const { allUsers } = storeToRefs(store)

// Hide users already in the CRM (Administrator always is) and Guest, which can't
// hold roles. Matched by name, as Frappe does, since their emails differ.
const excludedEmails = computed(() =>
  (allUsers.value || [])
    .filter((user) => isCrmUser(user.name) || user.name === 'Guest')
    .map((user) => user.email || user.name),
)

const show = defineModel({ type: Boolean })

const newUsers = ref([])
const role = ref('Sales User')

const description = computed(() => {
  return {
    'System Manager':
      'Can manage all aspects of the CRM, including user management, customizations and settings.',
    'Sales Manager':
      'Can manage and invite new users, and create public & private views (reports).',
    'Sales User':
      'Can work with leads and deals and create private views (reports).',
  }[role.value]
})

const roleOptions = computed(() => {
  return [
    { value: 'Sales User', label: __('Sales User') },
    ...(isAdmin() ? [{ value: 'Sales Manager', label: __('Manager') }] : []),
    ...(isAdmin() ? [{ value: 'System Manager', label: __('Admin') }] : []),
  ]
})

const addNewUser = createResource({
  url: 'crm.api.user.add_existing_users',
  makeParams: () => ({
    users: JSON.stringify(newUsers.value),
    role: role.value,
  }),
  onSuccess: () => {
    toast.success(__('Users Added Successfully'))
    newUsers.value = []
    show.value = false
    users.reload()
  },
  onError: (error) => {
    toast.error(error.messages[0] || __('Failed to Add Users'))
  },
})
</script>
