<!-- A deal's contacts as its side panel section: a header with the count and +, which picks a contact (people at the deal's organization first) or creates one, then ContactList's rows. Each change saves at once. -->
<template>
  <!-- a right-click on the header or space: Add contact, Arrange page; a row has its own -->
  <ActionContextMenu :groups="menuGroups">
    <section
      class="-mx-4 -my-3 flex min-w-0 grow flex-col"
      :aria-label="__('Contacts')"
    >
      <div
        class="sticky top-0 z-[1] flex h-[42px] shrink-0 items-center gap-1.5 bg-surface-base px-4"
      >
        <button
          type="button"
          class="-mx-1.5 flex min-w-0 items-center gap-1.5 rounded-4 px-1.5 py-1 text-base font-semibold text-ink-gray-8 focus-visible:bg-surface-gray-2 focus-visible:outline-none"
          :aria-expanded="open"
          @click="open = !open"
        >
          <span class="truncate">{{ __('Contacts') }}</span>
          <span v-if="rows.length" class="text-sm font-normal text-ink-gray-5">
            {{ rows.length }}
          </span>
          <span
            class="size-4 shrink-0 text-ink-gray-5"
            :class="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
            aria-hidden="true"
          />
        </button>
        <div class="ml-auto flex items-center">
          <Link
            value=""
            doctype="Contact"
            :groups="dealContactGroups(doc.organization)"
            :filters="getPickerFilters()"
            :onCreate="
              (value, close) => {
                close()
                create(value, doc.organization)
              }
            "
            @change="(contact) => contact && add(contact)"
          >
            <template #target="{ togglePopover }">
              <Button
                ref="addButton"
                variant="ghost"
                icon="lucide-plus"
                :label="addLabel"
                @click="togglePopover()"
              />
            </template>
          </Link>
        </div>
      </div>
      <div v-show="open" class="flex flex-col px-2 pb-3">
        <div
          v-if="!contacts.data && contacts.loading"
          class="flex flex-col gap-2 px-2 py-2"
        >
          <Skeleton v-for="i in 2" :key="i" class="h-9 w-full rounded" />
        </div>
        <p v-else-if="!rows.length" class="px-2 py-2 text-base text-ink-gray-4">
          {{ __('No contacts yet') }}
        </p>
        <ContactList
          v-else
          :contacts="rows"
          hasPrimary
          :canEmail="Boolean(writeRecordEmail)"
          :removeLabel="__('Remove from deal')"
          @setPrimary="setPrimary"
          @remove="remove"
          @email="writeRecordEmail"
          @changed="reload"
        />
      </div>
    </section>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { groupsOf, useRecordMenu } from '@/components/ContextMenu/recordMenu'
import ContactList from '@/components/Contacts/ContactList.vue'
import Link from '@/components/Controls/Link.vue'
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { useDealContacts } from '@/composables/dealContacts'
import { dealContactGroups } from '@/utils/fieldTransforms'
import { Button, Skeleton } from 'frappe-ui'
import { computed, inject, ref, useTemplateRef } from 'vue'

// the page also passes doctype and section
defineOptions({ inheritAttrs: false })

const props = defineProps({
  docname: { type: String, required: true },
  doc: { type: Object, required: true },
})

// the page's email composer, opened to a contact's address
const writeRecordEmail = inject('writeRecordEmail', null)

const { contacts, reload, add, remove, setPrimary, create, getPickerFilters } =
  useDealContacts(props.docname)
const rows = computed(() => contacts.data || [])
const open = ref(true)

// the header's +, which opens the contact picker under it
const addLabel = __('Add contact')
const addButton = useTemplateRef('addButton')
const menu = useRecordMenu()
const menuGroups = computed(() =>
  menu.isOn()
    ? groupsOf(
        [
          {
            label: addLabel,
            icon: 'lucide-plus',
            // the picker opens once the menu has handed back the focus
            onClick: () => afterMenuCloses(() => addButton.value?.$el.click()),
          },
        ],
        [menu.arrangeItem()],
      )
    : [],
)
</script>
