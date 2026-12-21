<!-- A list section of the Inbox's details panel, drawn as a record side panel's linked list section (LinkedListPanel): a header with the title, its count, a fold and an optional +, then one plain row per item. A row is a link (`to`) or opens what `onClick` opens, such as a task's dialog. -->
<template>
  <section class="-mx-4 -my-3 flex min-w-0 grow flex-col" :aria-label="title">
    <div
      class="sticky top-0 z-[1] flex h-[42px] shrink-0 items-center gap-1.5 bg-surface-base px-4"
    >
      <!-- the fold, as LinkedListPanel's header: a title that is a button -->
      <button
        type="button"
        class="-mx-1.5 flex min-w-0 items-center gap-1.5 rounded-4 px-1.5 py-1 text-base font-semibold text-ink-gray-8 focus-visible:bg-surface-gray-2 focus-visible:outline-none"
        :aria-expanded="open"
        @click="open = !open"
      >
        <span class="truncate">{{ title }}</span>
        <span v-if="count" class="text-sm font-normal text-ink-gray-5">
          {{ count }}
        </span>
        <span
          class="size-4 shrink-0 text-ink-gray-5"
          :class="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
          aria-hidden="true"
        />
      </button>
      <Button
        v-if="addLabel"
        class="ml-auto"
        variant="ghost"
        icon="lucide-plus"
        :label="addLabel"
        :tooltip="addLabel"
        @click="emit('add')"
      />
    </div>
    <div v-show="open" class="flex flex-col px-2 pb-3">
      <div v-if="loading" class="flex flex-col gap-2 px-2 py-2">
        <Skeleton v-for="i in 2" :key="i" class="h-6 w-full rounded" />
      </div>
      <p v-else-if="!items.length" class="px-2 py-2 text-base text-ink-gray-4">
        {{ emptyLabel }}
      </p>
      <template v-else>
        <!-- a row opens its record: a link, else (a task) its dialog -->
        <template v-for="item in items" :key="item.name">
          <RouterLink v-if="item.to" :to="item.to" :class="ROW">
            <InboxPanelListRow :item="item" />
          </RouterLink>
          <button v-else type="button" :class="ROW" @click="item.onClick()">
            <InboxPanelListRow :item="item" />
          </button>
        </template>
        <slot name="footer" />
      </template>
    </div>
  </section>
</template>

<script setup>
import InboxPanelListRow from '@/components/Inbox/InboxPanelListRow.vue'
import { Button, Skeleton } from 'frappe-ui'
import { ref } from 'vue'
import { RouterLink } from 'vue-router'

// the panel also passes doctype, docname, doc and section
defineOptions({ inheritAttrs: false })

defineProps({
  title: { type: String, required: true },
  /** A number, or such as "5+" when the list shows only some. */
  count: { type: [Number, String], default: 0 },
  /** `[{ name, label, detail, detailClass, to, onClick, icon, iconProps }]`. */
  items: { type: Array, required: true },
  loading: { type: Boolean, default: false },
  emptyLabel: { type: String, required: true },
  /** The +'s label; none draws no +. */
  addLabel: { type: String, default: '' },
})

const emit = defineEmits(['add'])

// LinkedListPanel's row
const ROW =
  'flex h-8 min-w-0 items-center gap-2 rounded-4 px-2 text-start text-base hover:bg-surface-gray-1 focus-visible:bg-surface-gray-1 focus-visible:outline-none'

// open or closed for this visit only
const open = ref(true)
</script>
