<!-- Link Unmatched senders to a lead or deal: one field that searches leads and deals together, each option with its status and a Lead or Deal badge, and whether to add the address or number to the record. For one sender, before any typing, the leads and deals that may be them show as "Suggested", each with why in the status's place. A Dialog with a combobox on a computer; on a phone a full-height BottomSheet, its search field over the results, which scroll in the sheet. -->
<template>
  <SheetDialog
    v-model:open="open"
    :title="__('Link to a lead or deal')"
    size="md"
    :fullHeight="isPhone"
  >
    <div class="flex flex-col gap-4">
      <p class="text-p-base text-ink-gray-6">{{ description }}</p>
      <template v-if="isPhone">
        <TextInput
          ref="field"
          v-model="query"
          type="search"
          :placeholder="__('Search leads and deals')"
          :aria-label="__('Lead or deal')"
        >
          <template #prefix>
            <span
              class="lucide-search size-4 text-ink-gray-5"
              aria-hidden="true"
            />
          </template>
        </TextInput>
        <div
          class="-mx-2 -mt-2 flex flex-col"
          role="listbox"
          :aria-label="__('Lead or deal')"
        >
          <p
            v-if="showsSuggested"
            class="flex h-8 items-center px-3 text-sm font-medium text-ink-gray-5"
          >
            {{ __('Suggested') }}
          </p>
          <!-- a native button: `as="button"` would resolve to frappe-ui's Button, registered app-wide -->
          <button
            v-for="option in phoneOptions"
            :key="option.value"
            type="button"
            class="group rounded-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
            role="option"
            :aria-selected="picked?.value === option.value"
            @click="pick(option.value)"
          >
            <ItemListRow
              size="lg"
              :selected="picked?.value === option.value"
              class="group-hover:bg-surface-gray-2"
            >
              <span class="block truncate">{{ option.label }}</span>
              <template #suffix>
                <span class="flex items-center gap-2">
                  <span v-if="option.status" class="text-sm text-ink-gray-5">
                    {{ option.status }}
                  </span>
                  <Badge variant="subtle" :label="option.kind" />
                </span>
              </template>
            </ItemListRow>
          </button>
          <p
            v-if="!found.length && !searching"
            class="px-3 text-center text-sm text-ink-gray-5"
            :class="showsSuggested ? 'py-4' : 'py-6'"
          >
            {{ emptyText }}
          </p>
        </div>
      </template>
      <Combobox
        v-else
        ref="field"
        v-model:open="searchOpen"
        :modelValue="picked?.value || null"
        :options="options"
        :query="query"
        :loading="searching"
        :filterable="false"
        :label="__('Lead or deal')"
        :placeholder="__('Search leads and deals')"
        :emptyText="emptyText"
        openOnFocus
        @update:modelValue="pick"
        @update:query="(text) => (query = text)"
      >
        <!-- no width of its own: the list keeps the field's width, a long name truncates -->
        <template #item-label="{ item }">
          <div class="w-0 min-w-full truncate">{{ item.label }}</div>
        </template>
        <template #item-suffix="{ item }">
          <span class="flex shrink-0 items-center gap-2">
            <span v-if="item.status" class="text-sm text-ink-gray-5">
              {{ item.status }}
            </span>
            <Badge variant="subtle" :label="item.kind" />
          </span>
        </template>
      </Combobox>
      <Checkbox v-if="!isPhone" v-model="addToRecord" :label="addLabel" />
    </div>
    <template #actions>
      <!-- on a phone the results scroll; the choice stays by the button -->
      <Checkbox
        v-if="isPhone"
        class="mb-4"
        v-model="addToRecord"
        :label="addLabel"
      />
      <Button
        class="w-full"
        variant="solid"
        :label="__('Link')"
        :disabled="!picked"
        :loading="unmatched.acting.value"
        @click="submit"
      />
    </template>
  </SheetDialog>
</template>

<script setup>
import SheetDialog from '@/components/SheetDialog.vue'
import {
  usePossibleMatches,
  useUnmatchedActions,
} from '@/composables/inboxUnmatched'
import { isPhone } from '@/composables/phone'
import { getRowTitle, getSenderAddress } from '@/utils/inbox'
import { findLinkOptions, getSuggestedOptions } from '@/utils/inboxUnmatched'
import { watchDebounced } from '@vueuse/core'
import {
  Badge,
  Button,
  Checkbox,
  Combobox,
  ItemListRow,
  TextInput,
} from 'frappe-ui'
import { computed, ref, shallowRef, useTemplateRef, watch } from 'vue'

const unmatched = useUnmatchedActions()
const rows = computed(() => unmatched.linking.value || [])

const open = computed({
  get: () => rows.value.length > 0,
  set: (value) => value || (unmatched.linking.value = null),
})

const query = ref('')
const searchOpen = ref(false)
const picked = ref(null)
const addToRecord = ref(true)
// each opening starts afresh, typing in the field; the dialog focuses its
// first control on open, so the field takes focus after it
const field = useTemplateRef('field')
watch(open, (isOpen) => {
  if (!isOpen) return
  query.value = ''
  picked.value = null
  addToRecord.value = true
  // the last opening's options are gone, and a search still on its way is dropped
  found.value = []
  searching.value = false
  searchId++
  setTimeout(() => field.value?.focus(), 50)
})

// one sender's possible matches, as the pane loaded them, until the user types
const matches = shallowRef(null)
watch(open, (isOpen) => {
  matches.value =
    isOpen && rows.value.length === 1 ? usePossibleMatches(rows.value[0]) : null
  if (matches.value && !matches.value.data && !matches.value.loading)
    matches.value.fetch()
})
const suggested = computed(() =>
  getSuggestedOptions(matches.value?.data || []).map((option) => ({
    ...option,
    suggested: true,
  })),
)
// a picked suggestion's title fills the field and keeps them shown
const showsSuggested = computed(
  () =>
    suggested.value.length > 0 &&
    (query.value.trim().length < 2 || Boolean(picked.value?.suggested)),
)
const phoneOptions = computed(() =>
  showsSuggested.value ? suggested.value : found.value,
)
const options = computed(() =>
  showsSuggested.value
    ? [{ group: __('Suggested'), options: suggested.value }]
    : found.value,
)

const description = computed(() =>
  rows.value.length === 1
    ? __("Moves {0}'s messages to the lead or deal you pick.", [
        getRowTitle(rows.value[0]),
      ])
    : __('Moves the messages of {0} senders to the lead or deal you pick.', [
        rows.value.length,
      ]),
)
const addLabel = computed(() =>
  rows.value.length === 1
    ? __('Add {0} to the record', [getSenderAddress(rows.value[0])])
    : __('Add their addresses and numbers to the record'),
)

// the record search, then each found lead's or deal's status; a newer search drops an older one's answer
const found = ref([])
const searching = ref(false)
let searchId = 0
watchDebounced(
  query,
  async (text) => {
    // the picked option's title fills the field; it is not a new search
    if (picked.value && text === picked.value.label) return
    picked.value = null
    const id = ++searchId
    if (text.trim().length < 2) {
      found.value = []
      searching.value = false
      return
    }
    searching.value = true
    const options = await findLinkOptions(text.trim()).catch(() => [])
    if (id !== searchId) return
    found.value = options
    searching.value = false
  },
  { debounce: 200 },
)
const emptyText = computed(() => {
  if (query.value.trim().length >= 2) return __('No leads or deals found')
  return showsSuggested.value
    ? __('Type a name, email or phone to search all')
    : __('Type a name, email or phone')
})

function pick(value) {
  picked.value =
    [...found.value, ...suggested.value].find(
      (option) => option.value === value,
    ) || null
}

async function submit() {
  const record = picked.value
  if (!record) return
  const linked = await unmatched.link(rows.value, record, {
    addToRecord: addToRecord.value,
  })
  if (linked) open.value = false
}
</script>
