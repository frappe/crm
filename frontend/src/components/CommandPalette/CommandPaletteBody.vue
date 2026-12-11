<!-- The palette's search and the Flow answer in the desktop dialog; a phone draws CommandPalettePhone. -->
<template>
  <FlowChatCard v-if="askFlow.open" surface="palette" />
  <!-- hidden, not removed: re-mounting the Combobox re-selects its active option -->
  <div v-show="!askFlow.open">
    <Combobox
      v-slot="{ activeOption }"
      as="div"
      class="crm-command-palette"
      nullable
      @update:model-value="onSelection"
    >
      <div class="flex items-center border-b border-outline-gray-1 px-1">
        <LucideSearch class="ms-3 size-4 shrink-0 text-ink-gray-4" />
        <Badge
          v-if="scope"
          :label="getDoctypeLabel(scope)"
          variant="subtle"
          size="lg"
          class="ms-3 shrink-0"
        />
        <button
          v-if="currentStep"
          type="button"
          class="ms-3 flex shrink-0 items-center gap-2 py-1 text-base font-semibold text-ink-gray-7"
          @mousedown.prevent
          @click="backCommandPalette"
        >
          {{ __(currentStep) }}
          <LucideChevronRight class="size-3 text-ink-gray-4" />
        </button>
        <ComboboxInput
          ref="inputRef"
          :display-value="() => commandPaletteQuery"
          :placeholder="placeholder"
          class="w-full min-w-0 border-none bg-transparent py-3.5 pe-4 ps-3 text-base text-ink-gray-8 placeholder-ink-gray-4 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
          autofocus
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="search"
          @input="onInput"
          @keydown.backspace="onBackspace"
          @keydown.up.down="navigated = true"
          @keydown.esc="onEscape"
          @keydown.right="onRight($event, activeOption)"
          @keydown.left="onLeft"
          @keydown.tab.capture="onTab($event, activeOption)"
          @keydown.enter.capture="onEnter($event, activeOption)"
        />
      </div>
      <CurrentFlowChat
        v-if="askFlow.session && !currentStep"
        :show-key="!commandPaletteQuery.trim()"
      />

      <!-- the height cap sits on the viewport: the root only clips, so a capped
           root would leave its h-full viewport unscrolled -->
      <ScrollArea
        ref="listArea"
        viewportClass="crm-command-palette-list max-h-[380px] min-h-[7rem] py-2"
      >
        <ComboboxOptions static :hold="true">
          <div
            v-if="commandPaletteLoading || !listedItems.length"
            class="flex flex-col items-center py-12 text-ink-gray-4"
          >
            <component
              :is="emptyIcon"
              class="mb-2.5 size-8 opacity-40"
              :class="{ 'animate-spin': isBusy }"
            />
            <span class="text-base">{{ emptyMessage }}</span>
            <button
              v-if="askRow && !isBusy"
              type="button"
              class="mt-3 flex items-center gap-1.5 text-sm text-ink-gray-6 hover:text-ink-gray-8"
              @mousedown.prevent
              @click="runCommandPaletteItem(askRow)"
            >
              <kbd
                class="rounded-1 bg-surface-gray-2 px-1 py-0.5 font-sans text-xs text-ink-gray-5"
              >
                Tab
              </kbd>
              {{ __('Ask Flow') }}
            </button>
          </div>
          <template v-else>
            <div v-for="group in commandPaletteGroups" :key="group.title">
              <div v-if="noteRow && group.title === 'Records'" class="px-2">
                <CommandPaletteRow :command="noteRow" :active="false" />
              </div>
              <div
                v-if="group.title"
                class="flex items-center gap-1.5 px-4 pb-1 pt-2 text-xs font-medium text-ink-gray-4"
              >
                {{ __(group.title) }}
                <LucideLoaderCircle
                  v-if="isRefreshing(group)"
                  class="size-3 animate-spin"
                  :aria-label="__('Searching...')"
                />
              </div>
              <ComboboxOption
                v-for="(item, index) in group.items"
                :key="item.id"
                v-slot="{ active }"
                :value="item"
                class="scroll-my-10 px-2"
                :class="[
                  item.disabled ? 'cursor-default' : 'cursor-pointer',
                  { 'scroll-mt-16': index === 0 },
                ]"
                :disabled="item.disabled"
              >
                <CommandPaletteRow
                  :command="item"
                  :active="active"
                  :query="commandPaletteQuery"
                  :href="hrefOf(item)"
                />
              </ComboboxOption>
            </div>
          </template>
        </ComboboxOptions>
      </ScrollArea>

      <!-- under the scrolling rows, on the footer's hairline; the arrows reach it last -->
      <div
        v-if="commandPalettePinned.length"
        class="shrink-0 border-t border-outline-gray-1 py-1.5"
        @pointermove="navigated = true"
      >
        <ComboboxOption
          v-for="item in commandPalettePinned"
          :key="item.id"
          v-slot="{ active }"
          :value="item"
          class="cursor-pointer px-2"
        >
          <CommandPaletteRow
            :command="item"
            :active="active"
            :href="hrefOf(item)"
          />
        </ComboboxOption>
      </div>

      <div
        class="flex items-center gap-4 border-t border-outline-gray-1 px-4 py-2.5 text-xs text-ink-gray-4"
      >
        <span
          v-for="(hint, index) in hintsFor(activeOption)"
          :key="index"
          class="flex items-center gap-1.5"
          :class="{ 'ms-auto': hint.trailing }"
        >
          <kbd
            v-for="key in hint.keys"
            :key="key"
            class="rounded-1 bg-surface-gray-2 px-1 py-0.5 font-sans text-ink-gray-5"
          >
            {{ key }}
          </kbd>
          {{ __(hint.label) }}
        </span>
      </div>
    </Combobox>
  </div>
</template>

<script setup>
import {
  Combobox,
  ComboboxInput,
  ComboboxOption,
  ComboboxOptions,
} from '@headlessui/vue'
import { Badge, ScrollArea } from 'frappe-ui'
import { getDoctypeLabel } from '@/utils/doctypeRoutes'
import { getPaletteHints, isCaretAtEnd } from './paletteHints'
import { correctionNote } from './recordRows'
import { scopePlaceholder } from './paletteScope'
import { hrefOf, isRefreshing, usePaletteInput } from './usePaletteInput'
import { computed } from 'vue'
import { SHORTCUTS, getModKey, matchesShortcut } from '@/utils/shortcuts'
import LucideChevronRight from '~icons/lucide/chevron-right'
import LucideLoaderCircle from '~icons/lucide/loader-circle'
import LucideSearch from '~icons/lucide/search'
import FlowChatCard from '@/components/FlowChat/FlowChatCard.vue'
import CurrentFlowChat from './CurrentFlowChat.vue'
import CommandPaletteRow from './CommandPaletteRow.vue'
import { askFlow, showAskFlow } from '@/components/FlowChat/askFlow'
import {
  backCommandPalette,
  commandPaletteBreadcrumbs,
  commandPaletteCorrection,
  commandPaletteDepth,
  commandPaletteGroups,
  commandPaletteItems,
  commandPaletteLevel as level,
  commandPaletteLoading,
  commandPalettePinned,
  commandPaletteQuery,
  commandPaletteScope as scope,
  runCommandPaletteItem,
} from '@/composables/useCommandPalette'

const {
  inputRef,
  listArea,
  navigated,
  isBusy,
  emptyIcon,
  emptyMessage,
  askRow,
  onInput,
  onBackspace,
  onEscape,
} = usePaletteInput({ highlightFirst: true })

const noteRow = computed(() => correctionNote(commandPaletteCorrection.value))

const currentStep = computed(() => commandPaletteBreadcrumbs.value.at(-1))

const placeholder = computed(() => {
  if (level.value?.placeholder) return __(level.value.placeholder)
  return scope.value
    ? scopePlaceholder(scope.value)
    : __('Search records or type a command...')
})

const NEW_TAB_KEY = getModKey()

function hintsFor(active) {
  return getPaletteHints({
    active,
    canAsk: Boolean(askRow.value),
    step: currentStep.value,
    scope: scope.value,
    query: commandPaletteQuery.value,
    newTabKey: NEW_TAB_KEY,
  })
}

// The ask row alone would be the active option, so Enter would send a half-typed question.
const listedItems = computed(() =>
  commandPaletteItems.value.length === 1
    ? commandPaletteItems.value.filter((item) => item !== askRow.value)
    : commandPaletteItems.value,
)

// headlessui also selects the active option when the input loses focus, as it
// does when the Flow answer takes over, or a stale one after a drill-down level
// replaced the rows: only a row still listed runs
function onSelection(command) {
  if (!command || askFlow.open) return
  if (commandPaletteItems.value.some((item) => item.id === command.id))
    runCommandPaletteItem(command)
}

// Shift+Enter runs the pinned Find row; Ctrl or ⌘+Enter opens the highlighted
// link in a new tab and keeps the palette as it is. With nothing to pick,
// headlessui's Enter would clear the typed text.
function onEnter(event, active) {
  const find =
    matchesShortcut(event, SHORTCUTS.findInList) &&
    commandPalettePinned.value[0]
  const href = (event.ctrlKey || event.metaKey) && active && hrefOf(active)
  if (find) runCommandPaletteItem(find)
  else if (href) window.open(href, '_blank', 'noopener')
  else if (active?.pinned ? navigated.value : listedItems.value.length) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

// Right arrow opens a record's or a person's actions, once the caret is at the end of the text
function onRight(event, active) {
  if (!active?.actions || !isCaretAtEnd(event.currentTarget)) return
  event.preventDefault()
  active.actions.run()
}

// Left arrow on empty text leaves a level, as Backspace does
function onLeft(event) {
  if (event.currentTarget.value || !commandPaletteDepth.value) return
  event.preventDefault()
  backCommandPalette()
}

// A row's own Tab action wins (search a type, other types); else Tab asks Flow;
// else it does nothing: headlessui would run the highlighted row on Tab.
// Tab opens the Flow card at once, so the dialog's focus trap must not see this
// Tab too: it would take the card's input for the last stop and wrap to the first.
function onTab(event, active) {
  event.preventDefault()
  event.stopPropagation()
  if (active?.tab) active.tab.run()
  else if (askRow.value) runCommandPaletteItem(askRow.value)
  else if (askFlow.session && !commandPaletteQuery.value.trim()) showAskFlow()
}
</script>
