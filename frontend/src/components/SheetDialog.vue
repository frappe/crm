<!-- A Dialog on a computer and a BottomSheet on a phone, with the same title, body and #actions.
     On a phone the actions stay pinned at the sheet's foot while a long body scrolls. -->
<template>
  <BottomSheet
    v-if="isPhone"
    v-model:open="open"
    :title="$slots['title-end'] ? '' : title"
    :aria-label="title"
    :dismissible="dismissible"
  >
    <!-- #title-end puts buttons at the title row's end; the title stays centred -->
    <div
      v-if="$slots['title-end']"
      class="sticky top-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-surface-base px-4 pb-3 pt-2"
    >
      <span />
      <h2 class="text-center text-3xl-semibold text-ink-gray-9">
        {{ title }}
      </h2>
      <div class="flex items-center justify-end gap-2">
        <slot name="title-end" />
      </div>
    </div>
    <div
      class="flex flex-col"
      :class="{ 'min-h-[calc(90dvh-5rem)]': fullHeight }"
    >
      <!-- with actions, the body keeps 8px of the 24px gap above them: the
           sheet's 90dvh cap leaves its scroller a fractional height, the
           browser stops a full scroll short of the last fraction of a
           pixel, and the pinned actions then cover the last field's edge -->
      <div
        class="flex flex-1 flex-col gap-4 px-4"
        :class="$slots.actions ? 'pb-2' : 'pb-8'"
      >
        <slot />
      </div>
      <div
        v-if="$slots.actions"
        class="sticky bottom-0 bg-surface-base px-4 pb-8 pt-4"
      >
        <slot name="actions" />
      </div>
    </div>
  </BottomSheet>
  <Dialog
    v-else
    v-model:open="open"
    :title="title"
    :size="size"
    :showCloseButton="showCloseButton"
  >
    <template v-if="$slots.title" #title>
      <slot name="title" />
    </template>
    <template #default>
      <slot />
    </template>
    <template v-if="$slots.actions" #actions>
      <slot name="actions" />
    </template>
  </Dialog>
</template>

<script setup>
import { isPhone, useBackClose } from '@/composables/phone'
import { BottomSheet, Dialog } from 'frappe-ui'

const props = defineProps({
  title: { type: String, default: '' },
  size: { type: String, default: 'lg' },
  /** Phone: the sheet keeps its full height, as a form with pickers or a keyboard needs. */
  fullHeight: { type: Boolean, default: false },
  /** Phone: a swipe, a tap outside or Back may close it. */
  dismissible: { type: Boolean, default: true },
  /** Computer: the Dialog's ✕; a #title of its own may draw one. */
  showCloseButton: { type: Boolean, default: true },
  /** Phone: Back closes it through an entry of its own; off when the URL hash holds it open. */
  closeOnBack: { type: Boolean, default: true },
})

const open = defineModel('open', { type: Boolean, default: false })

useBackClose(
  () => props.closeOnBack && isPhone.value && open.value,
  () => (open.value = false),
)
</script>
