<!-- Contact rows that never change height: avatar, name, a Primary badge where the link has one, and role (52px with a role, 40px without). A click opens the contact's card under the row, over the panel; one card at a time. ⋯ (on hover, and while the card is open) opens, sets as primary, emails or removes the contact. -->
<template>
  <div class="flex flex-col gap-1">
    <!-- a right-click on a row: its ⋯ items -->
    <ActionContextMenu
      v-for="contact in contacts"
      :key="contact.name"
      :groups="[{ items: getMenu(contact) }]"
    >
      <div class="group/row relative min-w-0 grow">
        <Popover
          :open="openName === contact.name"
          :offset="6"
          @update:open="(open) => setOpen(contact.name, open)"
        >
          <template #trigger>
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-5 pl-2 pr-11 text-left"
              :class="[
                contact.designation ? 'h-13' : 'h-10',
                openName === contact.name
                  ? 'bg-surface-gray-2'
                  : 'group-hover/row:bg-surface-gray-1',
              ]"
            >
              <Avatar
                class="!size-7.5 shrink-0"
                size="lg"
                :label="getContactName(contact)"
                :image="contact.image"
              />
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="flex min-w-0 items-center gap-2">
                  <span class="truncate text-base font-medium text-ink-gray-9">
                    {{ getContactName(contact) }}
                  </span>
                  <Badge
                    v-if="hasPrimary && contact.is_primary"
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
            </button>
          </template>
          <template #default>
            <ContactCard
              :contact="contact"
              :canWrite="Boolean(contact.can_write ?? canWrite)"
              :canEmail="canEmail"
              @email="(email) => emit('email', email)"
              @changed="emit('changed', contact.name)"
            />
          </template>
        </Popover>
        <div
          class="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 focus-within:opacity-100 group-hover/row:opacity-100"
          :class="
            (openName === contact.name || menuName === contact.name) &&
            '!opacity-100'
          "
        >
          <Dropdown
            :options="getMenu(contact)"
            align="end"
            :open="menuName === contact.name"
            @update:open="(open) => (menuName = open ? contact.name : null)"
          >
            <Button
              variant="ghost"
              icon="lucide-ellipsis"
              :label="__('More actions for {0}', [getContactName(contact)])"
            />
          </Dropdown>
        </div>
      </div>
    </ActionContextMenu>
  </div>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import ContactCard from '@/components/Contacts/ContactCard.vue'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getContactName } from '@/utils/contactList'
import { Avatar, Badge, Button, Dropdown, Popover } from 'frappe-ui'
import { ref } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** Rows with name, full_name, image, designation; `is_primary` and `can_write` when the link has them. */
  contacts: { type: Array, required: true },
  /** The link has a primary contact: show the badge and Set as primary. */
  hasPrimary: { type: Boolean, default: false },
  /** May edit a contact's emails and phones, for rows without `can_write`. */
  canWrite: { type: Boolean, default: false },
  /** The record takes email: an email line's send opens its composer. */
  canEmail: { type: Boolean, default: false },
  /** Offer Remove, labelled so, as "Remove from deal". */
  removeLabel: { type: String, default: '' },
})

const emit = defineEmits(['setPrimary', 'remove', 'email', 'changed'])

const router = useRouter()
const openName = ref(null)
const menuName = ref(null)

function setOpen(name, open) {
  if (open) openName.value = name
  else if (openName.value === name) openName.value = null
}

function getMenu(contact) {
  const close = () => (openName.value = null)
  return [
    {
      label: __('Open contact'),
      icon: 'lucide-arrow-up-right',
      onClick: () => router.push(getDoctypeRoute('Contact', contact.name)),
    },
    props.hasPrimary &&
      !contact.is_primary && {
        label: __('Set as primary contact'),
        icon: 'lucide-star',
        onClick: () => emit('setPrimary', contact.name),
      },
    props.canEmail &&
      contact.email && {
        label: __('Send email'),
        icon: 'lucide-mail',
        onClick: () => {
          close()
          emit('email', contact.email)
        },
      },
    props.removeLabel && {
      label: props.removeLabel,
      icon: 'lucide-user-minus',
      theme: 'red',
      onClick: () => {
        close()
        emit('remove', contact.name)
      },
    },
  ].filter(Boolean)
}
</script>
