<!-- A script's linkedList panel section: a header with its count and +, then contact rows with their cards when it lists Contacts, else one plain row per record that opens it. -->
<template>
  <!-- a right-click on the header or space: its + items, Arrange page; a contact row has its own -->
  <ActionContextMenu :groups="menuGroups">
    <section class="-mx-4 -my-3 flex min-w-0 grow flex-col" :aria-label="title">
      <div
        class="sticky top-0 z-[1] flex h-[42px] shrink-0 items-center gap-1.5 bg-surface-base px-4"
      >
        <button
          type="button"
          class="-mx-1.5 flex min-w-0 items-center gap-1.5 rounded-4 px-1.5 py-1 text-base font-semibold text-ink-gray-8 focus-visible:bg-surface-gray-2 focus-visible:outline-none"
          :aria-expanded="open"
          @click="open = !open"
        >
          <span class="truncate">{{ title }}</span>
          <span v-if="total" class="text-sm font-normal text-ink-gray-5">
            {{ total }}
          </span>
          <span
            class="size-4 shrink-0 text-ink-gray-5"
            :class="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
            aria-hidden="true"
          />
        </button>
        <div class="ml-auto flex items-center">
          <LinkedListActions
            compact
            :doctype="doctype"
            :fieldname="fieldname"
            :value="value"
            :label="label"
            :addExisting="addExisting"
            :linkedList="linkedList"
            @linked="linkedList.resource.reload()"
          />
        </div>
      </div>
      <div v-show="open" class="flex flex-col px-2 pb-3">
        <div
          v-if="!response.records && linkedList.resource.loading"
          class="flex flex-col gap-2 px-2 py-2"
        >
          <Skeleton v-for="i in 2" :key="i" class="h-9 w-full rounded" />
        </div>
        <p
          v-else-if="!records.length"
          class="px-2 py-2 text-base text-ink-gray-4"
        >
          {{ __('No {0}', [title.toLowerCase()]) }}
        </p>
        <ContactList
          v-else-if="isContact"
          :contacts="records"
          :canWrite="Boolean(response.permissions?.write)"
          :canEmail="canEmail"
          :removeLabel="removeLabel"
          @remove="unlink"
          @email="(email) => emit('email', email)"
        />
        <div v-else class="flex flex-col">
          <RouterLink
            v-for="record in records"
            :key="record.name"
            :to="getDoctypeRoute(doctype, record.name) || ''"
            class="flex h-8 items-center gap-2 rounded-4 px-2 text-base hover:bg-surface-gray-1"
          >
            <span class="min-w-0 truncate text-ink-gray-8">
              {{ getPhoneTitle(record, parts) }}
            </span>
            <span class="ml-auto shrink-0 truncate text-sm text-ink-gray-5">
              {{ getSecondary(record) }}
            </span>
          </RouterLink>
        </div>
        <Button
          v-if="records.length < (total || 0)"
          class="mx-2 mt-1 self-start"
          variant="ghost"
          :label="__('Load more')"
          :loading="linkedList.resource.loading"
          @click="linkedList.loadMore()"
        />
      </div>
    </section>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { groupsOf, useRecordMenu } from '@/components/ContextMenu/recordMenu'
import ContactList from '@/components/Contacts/ContactList.vue'
import LinkedListActions from '@/components/GenericRecord/LinkedListActions.vue'
import {
  getLinkedListItems,
  getUnlinkLabel,
  unlinkRecord,
} from '@/components/GenericRecord/linkedListActions'
import { getMeta } from '@/stores/meta'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import {
  getPhoneLine,
  getPhoneRowParts,
  getPhoneStatus,
  getPhoneTitle,
} from '@/utils/genericListPhone'
import { Button, Skeleton } from 'frappe-ui'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'

// a linkedList tab's props, as mergePanelSections gives them, and the section's
const props = defineProps({
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  value: { type: String, required: true },
  label: { type: String, default: '' },
  addExisting: { type: Boolean, default: false },
  /** The child table whose `fieldname` links here, when the link is through one. */
  childDoctype: { type: String, default: '' },
  /** The page's linked list for this section, from useLinkedLists. */
  linkedList: { type: Object, required: true },
  /** The section's heading, translated. */
  title: { type: String, required: true },
  /** The record's doctype, for "Remove from <doctype>". */
  recordDoctype: { type: String, default: '' },
  /** The record takes email, so a contact's email opens its composer. */
  canEmail: { type: Boolean, default: false },
  /** Whether the section starts open; a page script's `collapsed` closes it. */
  startsOpen: { type: Boolean, default: true },
})

const emit = defineEmits(['email'])

// open or closed for this visit only
const open = ref(props.startsOpen)
const response = computed(() => props.linkedList.resource.data || {})
const records = computed(() => response.value.records || [])
const total = computed(() => response.value.total)
const isContact = computed(() => props.doctype === 'Contact')

const meta = getMeta(props.doctype)
// a row titled by the link to this record is titled by its name, as on a phone
const parts = computed(() => {
  const rowParts = getPhoneRowParts(
    response.value.columns || [],
    meta.doctypeMeta.value,
  )
  if (rowParts.titleKey !== props.fieldname) return rowParts
  return { ...rowParts, titleKey: 'name' }
})
const cellOptions = computed(() => ({
  linkTitles: response.value.link_titles || {},
  meta: meta.doctypeMeta.value,
}))

// status when the list has one, else the first other column
function getSecondary(record) {
  const { status, line } = parts.value
  const shown = getPhoneStatus(record, status, cellOptions.value)?.label
  return shown || getPhoneLine(record, line.slice(0, 1), cellOptions.value)
}

const removeLabel = computed(() =>
  getUnlinkLabel(props, response.value.permissions, props.recordDoctype),
)

function unlink(name) {
  unlinkRecord(props.linkedList, props, name)
}

const menu = useRecordMenu()
const menuGroups = computed(() =>
  menu.isOn()
    ? groupsOf(
        getLinkedListItems({
          ...props,
          onLinked: () => props.linkedList.resource.reload(),
        }),
        [menu.arrangeItem()],
      )
    : [],
)
</script>
