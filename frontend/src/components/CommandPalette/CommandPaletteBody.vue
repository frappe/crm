<!-- The palette's search and the Flow answer, in the desktop dialog or the phone's full-screen layer. -->
<template>
  <FlowChatCard v-if="askFlow.open" surface="palette" />
  <!-- hidden, not removed: re-mounting the Combobox re-selects its active option -->
  <div
    v-show="!askFlow.open"
    :class="{ 'flex min-h-0 flex-1 flex-col': isPhone }"
  >
    <Combobox
      v-slot="{ activeOption }"
      as="div"
      class="crm-command-palette"
      :class="{ 'flex min-h-0 flex-1 flex-col': isPhone }"
      nullable
      @update:model-value="onSelection"
    >
      <div
        :class="
          isPhone
            ? 'flex h-14 shrink-0 items-center gap-1 border-b border-outline-gray-1 pe-3 ps-1.5'
            : 'flex items-center border-b border-outline-gray-1 px-1'
        "
      >
        <Button
          v-if="isPhone"
          variant="ghost"
          size="md"
          icon="lucide-arrow-left"
          :aria-label="currentStep ? __('Back') : __('Close search')"
          @mousedown.prevent
          @click="onPhoneBack"
        />
        <div
          :class="
            isPhone
              ? 'flex h-10 min-w-0 flex-1 items-center rounded-6 bg-surface-gray-2 ps-2.5'
              : 'contents'
          "
        >
          <LucideSearch
            class="size-4 shrink-0 text-ink-gray-4"
            :class="{ 'ms-3': !isPhone }"
          />
          <!-- outline on a phone: its search box has the subtle fill already -->
          <Badge
            v-if="scope"
            :label="getDoctypeLabel(scope)"
            :variant="isPhone ? 'outline' : 'subtle'"
            size="lg"
            class="shrink-0"
            :class="isPhone ? 'ms-2' : 'ms-3'"
          />
          <Button
            v-if="isPhone && scope"
            variant="ghost"
            size="sm"
            icon="lucide-x"
            class="ms-0.5 shrink-0"
            :aria-label="__('Search all records')"
            @mousedown.prevent
            @click="clearCommandPaletteScope"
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
          <!-- 16 px on a phone, so iOS does not zoom in on focus -->
          <ComboboxInput
            ref="inputRef"
            :display-value="() => commandPaletteQuery"
            :placeholder="placeholder"
            class="w-full min-w-0 border-none bg-transparent text-ink-gray-8 placeholder-ink-gray-4 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
            :class="
              isPhone ? 'px-2 py-2 text-lg' : 'py-3.5 pe-4 ps-3 text-base'
            "
            autofocus
            autocomplete="off"
            spellcheck="false"
            enterkeyhint="search"
            @input="onInput"
            @keydown.backspace="onBackspace"
            @keydown.up.down="navigated = true"
            @keydown.esc="onEscape"
            @keydown.tab.capture="onTab($event, activeOption)"
            @keydown.enter.capture="onEnter($event, activeOption)"
          />
          <button
            v-if="isPhone && commandPaletteQuery"
            type="button"
            class="grid size-9 shrink-0 place-items-center text-ink-gray-5"
            :aria-label="__('Clear')"
            @mousedown.prevent
            @click="clearQuery"
          >
            <LucideX class="size-4" />
          </button>
        </div>
      </div>
      <CurrentFlowChat
        v-if="askFlow.session && !currentStep"
        :show-key="!isPhone && !commandPaletteQuery.trim()"
      />
      <!-- a phone has no Tab key: Ask Flow is a row above the results -->
      <button
        v-if="isPhone && askRow"
        type="button"
        class="mx-2 mt-2 flex min-h-11 items-center gap-2.5 rounded-6 border border-outline-gray-2 px-3 text-start text-base text-ink-gray-8 active:bg-surface-gray-2"
        @mousedown.prevent
        @click="runCommandPaletteItem(askRow)"
      >
        <LucideSparkles class="size-4 shrink-0 text-ink-gray-5" />
        <span class="min-w-0 flex-1 truncate">
          {{ __('Ask Flow about "{0}"', [commandPaletteQuery.trim()]) }}
        </span>
      </button>

      <!-- the height cap sits on the viewport: the root only clips, so a capped
           root would leave its h-full viewport unscrolled -->
      <ScrollArea
        ref="listArea"
        :class="{ 'min-h-0 flex-1': isPhone }"
        :viewportClass="
          isPhone
            ? 'crm-command-palette-list py-2'
            : 'crm-command-palette-list max-h-[380px] min-h-[7rem] py-2'
        "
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
              v-if="askRow && !isBusy && !isPhone"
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
            <div v-for="group in shownGroups" :key="group.title">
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
                  :touch="isPhone"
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
            :touch="isPhone"
          />
        </ComboboxOption>
      </div>

      <div
        v-if="!isPhone"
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
import { Badge, Button, ScrollArea } from 'frappe-ui'
import router from '@/router'
import { getDoctypeLabel } from '@/utils/doctypeRoutes'
import { getPaletteHints } from './paletteHints'
import { scopePlaceholder } from './paletteScope'
import { computed, nextTick, ref, watch } from 'vue'
import LucideChevronRight from '~icons/lucide/chevron-right'
import LucideLoaderCircle from '~icons/lucide/loader-circle'
import LucideSearch from '~icons/lucide/search'
import LucideSearchX from '~icons/lucide/search-x'
import LucideSparkles from '~icons/lucide/sparkles'
import LucideX from '~icons/lucide/x'
import FlowChatCard from '@/components/FlowChat/FlowChatCard.vue'
import CurrentFlowChat from './CurrentFlowChat.vue'
import CommandPaletteRow from './CommandPaletteRow.vue'
import {
  askFlow,
  hideAskFlow,
  showAskFlow,
} from '@/components/FlowChat/askFlow'
import { isPhone, useBackClose } from '@/composables/phone'
import {
  backCommandPalette,
  clearCommandPaletteScope,
  closeCommandPalette,
  commandPaletteBreadcrumbs,
  commandPaletteDepth,
  commandPaletteGroups,
  commandPaletteItems,
  commandPaletteLoading,
  commandPaletteOpen,
  commandPalettePinned,
  commandPaletteQuery,
  commandPaletteScope as scope,
  commandPaletteSearching,
  runCommandPaletteItem,
} from '@/composables/useCommandPalette'

const inputRef = ref(null)
const listArea = ref(null)

const currentStep = computed(() => commandPaletteBreadcrumbs.value.at(-1))

// Never re-key the Combobox: headlessui selects the active option on blur.
// A new level's list starts at its top, not where the last one was scrolled.
watch(
  [commandPaletteOpen, commandPaletteDepth, scope, () => askFlow.open],
  () =>
    nextTick(() => {
      const input = inputRef.value?.$el
      if (!input || askFlow.open) return
      input.value = commandPaletteQuery.value
      input.focus()
      listArea.value?.viewportElement?.scrollTo?.({ top: 0 })
    }),
  { immediate: true },
)

// On a phone the Flow answer fills the layer, so phone Back returns to the search.
useBackClose(() => isPhone.value && askFlow.open, hideAskFlow)

const isBusy = computed(
  () => commandPaletteLoading.value || commandPaletteSearching.value,
)

// Records shown while the typed text's own answer loads; a lone "Searching" row spins itself.
function isRefreshing(group) {
  return (
    group.title === 'Records' &&
    commandPaletteSearching.value &&
    !group.items.some((item) => item.spin)
  )
}

const emptyIcon = computed(() => {
  if (isBusy.value) return LucideLoaderCircle
  return commandPaletteQuery.value ? LucideSearchX : LucideSearch
})

const placeholder = computed(() => {
  if (scope.value) return scopePlaceholder(scope.value)
  return isPhone.value
    ? __('Search records or ask')
    : __('Search records or type a command...')
})

const NEW_TAB_KEY = /Mac|iPhone|iPad/.test(navigator.platform || '')
  ? '⌘'
  : 'Ctrl'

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

// a row with a route is a link to it
function hrefOf(command) {
  return command.to ? router.resolve(command.to).href : ''
}

const askRow = computed(() =>
  commandPaletteItems.value.find((item) => item.id === 'ask-flow'),
)

// The phone draws the ask row above the results instead.
const shownGroups = computed(() =>
  isPhone.value
    ? commandPaletteGroups.value
        .map((group) => ({ ...group, items: withoutAskRow(group.items) }))
        .filter((group) => group.items.length)
    : commandPaletteGroups.value,
)

// The ask row alone would be the active option, so Enter would send a half-typed question.
const listedItems = computed(() =>
  isPhone.value || commandPaletteItems.value.length === 1
    ? withoutAskRow(commandPaletteItems.value)
    : commandPaletteItems.value,
)

function withoutAskRow(items) {
  return items.filter((item) => item !== askRow.value)
}

const emptyMessage = computed(() => {
  if (commandPaletteLoading.value) return __('Loading...')
  if (commandPaletteSearching.value) return __('Searching...')
  return commandPaletteQuery.value
    ? __('No results for "{0}"', [commandPaletteQuery.value])
    : __('Type to search')
})

// the pinned row is first to pick while the records load: Enter runs it only
// once the user went to it
const navigated = ref(false)

function onInput(event) {
  navigated.value = false
  commandPaletteQuery.value = event.target.value
}

function clearQuery() {
  commandPaletteQuery.value = ''
  const input = inputRef.value?.$el
  if (input) input.value = ''
}

function clearTypedText() {
  if (!commandPaletteQuery.value) return false
  clearQuery()
  return true
}

function onPhoneBack() {
  if (!backCommandPalette() && !clearCommandPaletteScope())
    closeCommandPalette()
}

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
  const find = event.shiftKey && commandPalettePinned.value[0]
  const href = (event.ctrlKey || event.metaKey) && active && hrefOf(active)
  if (find) runCommandPaletteItem(find)
  else if (href) window.open(href, '_blank', 'noopener')
  else if (active?.pinned ? navigated.value : listedItems.value.length) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

// on empty text: out of a drill-down level, else out of the scope
function onBackspace(event) {
  if (event.currentTarget.value) return
  if (commandPaletteDepth.value) backCommandPalette()
  else if (!clearCommandPaletteScope()) return
  event.preventDefault()
}

// a drill-down level, then the scope, then the typed text, before the palette
// closes; headlessui would empty the input but keep the text's rows
function onEscape(event) {
  const stepped =
    backCommandPalette() || clearCommandPaletteScope() || clearTypedText()
  if (!stepped) return
  event.preventDefault()
  event.stopPropagation()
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
