<!-- The booking link of a new event on a lead or deal: the page, the link and Copy, then the title of the time fields. Each state keeps the field's height. -->
<template>
  <div v-if="booking.state === 'noPages'" class="flex items-center gap-3">
    <div
      class="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-gray-2"
    >
      <LucideCalendarOff class="size-4 text-ink-gray-5" />
    </div>
    <div class="flex flex-col gap-1">
      <p class="text-base-medium text-ink-gray-8">
        {{ __("You don't host a booking page") }}
      </p>
      <p class="text-p-sm text-ink-gray-5">
        {{
          __('Pick a time below, or ask a sales manager to add you as a host.')
        }}
      </p>
    </div>
  </div>
  <div v-else class="flex flex-col gap-4">
    <FormControl
      type="select"
      variant="outline"
      :label="__('Booking page')"
      :options="pageOptions"
      :modelValue="booking.page"
      :disabled="!booking.pages"
      @update:modelValue="booking.selectPage"
    />
    <div class="flex items-start gap-2">
      <TextInput
        class="min-w-0 flex-1"
        variant="outline"
        readonly
        :label="__('Booking link')"
        :modelValue="booking.invite?.url || ''"
        :placeholder="placeholder"
        :error="booking.error"
        @copy="booking.markCopied"
      >
        <template #description>
          <span data-booking-note class="block truncate" :title="note">
            {{ note }}
          </span>
        </template>
        <template #prefix>
          <LucideLink class="size-4 text-ink-gray-5" />
          <Skeleton
            v-if="booking.state === 'loading'"
            class="ml-2 h-2.5 w-48 rounded"
          />
        </template>
        <template #suffix>
          <!-- -me-1.5: the suffix's 8px end padding down to the 2px the button has above and below -->
          <Button
            class="-me-1.5"
            variant="ghost"
            size="xs"
            icon="lucide-copy"
            :aria-label="__('Copy link')"
            :disabled="booking.state !== 'ready'"
            @click="booking.copy"
          />
        </template>
      </TextInput>
      <!-- 22px: the label's line and gap, so the menu sits beside the input -->
      <div class="mt-[22px]">
        <Dropdown :options="moreOptions" align="end">
          <Button
            variant="outline"
            icon="lucide-more-horizontal"
            :aria-label="__('More link actions')"
            :disabled="!canRevoke"
          />
        </Dropdown>
      </div>
    </div>
  </div>
  <div class="border-t border-outline-gray-1" />
  <div class="flex flex-col gap-1">
    <h4 class="text-base-medium text-ink-gray-8">
      {{ hasLink ? __('Or pick a time yourself') : __('Pick a time') }}
    </h4>
    <p v-if="hasLink" class="text-p-sm text-ink-gray-5">
      {{
        __('Leave this empty and {0} picks a time from the link.', [
          booking.guestName,
        ])
      }}
    </p>
  </div>
</template>

<script setup>
import { bookingPageLabel, NO_LINK } from '@/composables/bookingInvite'
import { Button, Dropdown, FormControl, Skeleton, TextInput } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  booking: { type: Object, required: true },
})

const hasLink = computed(() => !NO_LINK.includes(props.booking.state))

const pageOptions = computed(() =>
  (props.booking.pages || []).map((page) => ({
    label: bookingPageLabel(page),
    value: page.name,
  })),
)

const placeholder = computed(() =>
  props.booking.state === 'noEmail'
    ? __('Add an email to {0} first', [props.booking.recordName])
    : '',
)

const canRevoke = computed(
  () => props.booking.state === 'ready' && !!props.booking.sharedBy,
)

const moreOptions = computed(() => [
  {
    label: __('Revoke link'),
    icon: 'lucide-ban',
    theme: 'red',
    onClick: () => props.booking.revoke(),
  },
])

const SHARED_BY = {
  Copy: () => __('Copied'),
  Email: () => __('Emailed'),
}

// a blank line while loading, so the dialog does not grow when the note comes
const note = computed(() => {
  if (props.booking.state !== 'ready') return ' '
  const booksOnto = __('For {0} · one booking · expires {1}', [
    props.booking.recordName,
    props.booking.expiresOn,
  ])
  const shared = SHARED_BY[props.booking.sharedBy]
  return shared ? `${shared()} · ${booksOnto}` : booksOnto
})
</script>
