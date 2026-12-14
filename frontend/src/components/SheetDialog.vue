<!-- A Dialog on a computer and a BottomSheet on a phone, with the same title, body and #actions.
     On a phone the actions stay pinned at the sheet's foot while a long body scrolls. -->
<template>
  <BottomSheet
    v-if="isPhone"
    v-model:open="open"
    :title="hasOwnTitle ? '' : title"
    :aria-label="title"
    :dismissible="dismissible"
  >
    <!-- #title-end puts buttons at the title row's end; the title stays centred -->
    <div
      v-if="hasOwnTitle"
      class="sticky top-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-surface-base px-4 pb-3 pt-2"
    >
      <span />
      <div class="flex flex-col items-center gap-1">
        <h2 v-if="title" class="text-center text-3xl-semibold text-ink-gray-9">
          {{ title }}
        </h2>
        <p v-if="subtitle" class="text-center text-p-sm text-ink-gray-5">
          {{ subtitle }}
        </p>
        <!-- a title still on its way, such as a record body's, at the lines' heights -->
        <template v-if="!title">
          <Skeleton class="my-[3.5px] h-5 w-40 rounded" />
          <Skeleton class="my-1 h-3 w-48 rounded" />
        </template>
      </div>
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
import { BottomSheet, Dialog, Skeleton } from 'frappe-ui'
import { computed, useSlots } from 'vue'

const props = defineProps({
  title: { type: String, default: '' },
  /** Phone: a line under the title. */
  subtitle: { type: String, default: '' },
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

const slots = useSlots()
// buttons at the title row's end, or a subtitle, need the sheet's own title row
const hasOwnTitle = computed(() =>
  Boolean(slots['title-end'] || props.subtitle),
)

useBackClose(
  () => props.closeOnBack && isPhone.value && open.value,
  () => (open.value = false),
)
</script>
