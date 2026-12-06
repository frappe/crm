<!-- CRM's User picker: the kit's Link over CRM's users, each with its avatar and
     availability dot, in the list and on the picked value. -->
<template>
  <div v-if="field.readOnly" :class="{ 'space-y-1.5': !panel }">
    <FormLabel v-if="!panel" :label="field.label" :required="field.reqd" />
    <div
      class="flex h-7 min-w-0 items-center gap-1.5 text-base text-ink-gray-8"
      :class="{ 'px-2': panel }"
    >
      <UserAvatar v-if="modelValue" :user="modelValue" size="xs" />
      <span class="truncate">{{
        modelValue && getUser(modelValue).full_name
      }}</span>
    </div>
  </div>
  <component
    :is="LinkField"
    v-else
    v-bind="$attrs"
    :panel="panel"
    :field="linkField"
    :modelValue="modelValue"
  >
    <template #item-prefix="{ item }">
      <UserAvatar class="me-1" :user="item.value" size="xs" />
    </template>
  </component>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { usersStore } from '@/stores/users'
import {
  CreateRecordKey,
  LinkTitlesKey,
  getFieldComponent,
} from '@framework/ui/FormLayout'
import { FormLabel } from 'frappe-ui'
import { computed, inject, provide } from 'vue'

// the row's props and listeners go to the picker; the read-only view takes none
defineOptions({ inheritAttrs: false })

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: String, default: null },
  panel: { type: Boolean, default: false },
})

const LinkField = getFieldComponent('Link')
const { users, getUser } = usersStore()

const linkField = computed(() => ({ ...props.field, fieldtype: 'Link' }))

// users show by their full names, and none is created from a record
const userTitles = computed(() =>
  Object.fromEntries(
    (users.data?.crmUsers || []).map((user) => [
      `User::${user.name}`,
      getUser(user.name).full_name,
    ]),
  ),
)
const titles = inject(LinkTitlesKey, null)
provide(
  LinkTitlesKey,
  computed(() => ({ ...titles?.value, ...userTitles.value })),
)
provide(CreateRecordKey, null)
</script>
