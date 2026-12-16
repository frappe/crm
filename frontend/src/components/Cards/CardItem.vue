<!-- One card of the Cards view: title, the subtitle (a linked record with its
     icon), the body as plain lines clamped by `bodyLines`, and the footer
     fields as the list draws them. The checkbox and ⋯ sit over the title's end:
     on hover or focus at a computer, ⋯ always on a phone. -->
<template>
  <article
    class="group relative flex min-w-0 flex-col gap-2 rounded-6 border bg-surface-base px-4 pb-3 pt-3.5 text-base"
    :class="
      selected
        ? 'border-outline-gray-5 ring-1 ring-outline-gray-5'
        : 'border-outline-gray-2 hover:border-outline-gray-3'
    "
    :data-row-name="row.name"
    @click="onCardClick"
  >
    <!-- covers the card, so a click anywhere opens it; links and buttons sit above it -->
    <RouterLink v-slot="{ href, navigate }" :to="link" custom>
      <a
        :href="href"
        class="absolute inset-0 rounded-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-4"
        :aria-label="title"
        @click="onClick($event, navigate)"
      />
    </RouterLink>
    <div
      class="pointer-events-none relative flex min-w-0 flex-col gap-1.5 [&_[data-slot=trigger]]:pointer-events-auto"
    >
      <div
        class="truncate text-base-medium text-ink-gray-9"
        :class="{ 'pe-8': alwaysShowsActions }"
      >
        {{ title }}
      </div>
      <RouterLink
        v-if="subtitle?.route"
        :to="subtitle.route"
        class="flex w-max max-w-full items-center gap-1.5 text-ink-gray-6 hover:text-ink-gray-8 focus-visible:rounded-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
        :class="selecting ? 'pointer-events-none' : 'pointer-events-auto'"
        :tabindex="selecting ? -1 : undefined"
        @click.stop
      >
        <component
          :is="subtitle.icon"
          v-if="subtitle.icon"
          class="size-4 shrink-0"
        />
        <span class="truncate hover:underline">{{ subtitle.label }}</span>
      </RouterLink>
      <div v-else-if="subtitle" class="truncate text-ink-gray-6">
        {{ subtitle.label }}
      </div>
    </div>
    <p
      v-if="body"
      class="pointer-events-none relative whitespace-pre-line break-words text-p-base text-ink-gray-7"
      :style="clamp"
    >
      {{ body }}
    </p>
    <div
      v-if="footer.length"
      class="pointer-events-none relative mt-auto flex min-w-0 items-center justify-between gap-3 pt-1.5 [&_[data-slot=trigger]]:pointer-events-auto"
    >
      <div
        v-for="(cell, i) in footer"
        :key="cell.fieldname"
        class="flex min-w-0"
        :class="i === 0 && footer.length > 1 ? 'flex-1' : 'shrink-0'"
      >
        <ScriptCell
          v-if="cell.override"
          :column="{ fieldname: cell.fieldname }"
          :row="row"
          :override="cell.override"
          :doctype="doctype"
        />
        <GenericCell
          v-else
          :column="cell.column"
          :record="row"
          :options="cellOptions"
        />
      </div>
    </div>
    <div
      v-if="showsActions"
      class="absolute end-2 top-2 z-10 flex items-center gap-0.5 rounded-4 bg-surface-base ps-1"
      :class="
        alwaysShowsActions || menuOpen
          ? 'opacity-100'
          : 'opacity-0 focus-within:opacity-100 group-hover:opacity-100'
      "
      @pointerdown="(event) => isPhone && event.stopPropagation()"
    >
      <button
        v-if="!isPhone || selecting"
        type="button"
        role="checkbox"
        :aria-checked="selected"
        :aria-label="__('Select {0}', [title])"
        class="flex size-7 items-center justify-center rounded-4 hover:bg-surface-gray-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
        @click="emit('toggle')"
      >
        <Checkbox
          :modelValue="selected"
          class="pointer-events-none"
          tabindex="-1"
          aria-hidden="true"
        />
      </button>
      <DropdownSheet
        v-if="!selecting && menu.length"
        :options="menu"
        :title="title"
        align="end"
        @update:open="(open) => (menuOpen = open)"
      >
        <Button
          variant="ghost"
          icon="lucide-ellipsis"
          :aria-label="__('More actions')"
        />
      </DropdownSheet>
    </div>
  </article>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import GenericCell from '@/components/ListViews/GenericCell.vue'
import ScriptCell from '@/components/ListViews/ScriptCell.vue'
import { isPhone } from '@/composables/phone'
import { Button, Checkbox } from 'frappe-ui'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  row: { type: Object, required: true },
  // the record's route, which a click on the card opens
  link: { type: [Object, String], required: true },
  title: { type: String, required: true },
  // { label, route?, icon? } (utils/cards getCardSubtitle), or null
  subtitle: { type: Object, default: null },
  body: { type: String, default: '' },
  bodyLines: { type: Number, default: 3 },
  // [{ fieldname, column, override }]: the list's column, and cards.js's own
  footer: { type: Array, default: () => [] },
  // linkTitles, meta and formatters, as GenericCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  // the ⋯ menu's option groups (utils/cards getCardMenu)
  menu: { type: Array, default: () => [] },
  selected: { type: Boolean, default: false },
  // a card is picked, not opened, by a click: some card is selected, or a phone's Select is on
  selecting: { type: Boolean, default: false },
})

const emit = defineEmits(['toggle', 'open'])

const router = useRouter()
const menuOpen = ref(false)
// a phone has no hover; a picked card shows every checkbox
const alwaysShowsActions = computed(() => isPhone.value || props.selecting)
const showsActions = computed(
  () => !isPhone.value || props.selecting || props.menu.length > 0,
)
const clamp = computed(() => ({
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: props.bodyLines,
  overflow: 'hidden',
}))

// a click on a hover target, such as the footer's time, lands outside the card's
// link; it opens or picks the card as the link would
function onCardClick(event) {
  if (event.defaultPrevented || event.target.closest('a, button')) return
  if (props.selecting) return emit('toggle')
  emit('open')
  router.push(props.link)
}

// a click picks while selecting; else it opens the record, and a
// Cmd/Ctrl-click leaves the link to the browser (a new tab)
function onClick(event, navigate) {
  event.stopPropagation()
  if (props.selecting) {
    event.preventDefault()
    emit('toggle')
    return
  }
  emit('open')
  navigate(event)
}
</script>
