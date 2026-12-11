<!-- The palette's search and the Flow answer, in the desktop dialog or the phone's full-screen layer. -->
<template>
  <FlowChatCard v-if="askFlow.open" surface="palette" />
  <!-- hidden, not removed: re-mounting the Combobox re-selects its active option -->
  <div
    v-show="!askFlow.open"
    :class="{ 'flex min-h-0 flex-1 flex-col': isPhone }"
  >
    <Combobox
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
            :placeholder="
              isPhone
                ? __('Search records or ask')
                : __('Search records or type a command...')
            "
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
            @keydown.esc="onEscape"
            @keydown.tab="onTab"
            @keydown.enter.capture="onEnter"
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
                <CommandPaletteRow :command="item" :active="active" />
              </ComboboxOption>
            </div>
          </template>
        </ComboboxOptions>
      </ScrollArea>

      <div
        v-if="!isPhone"
        class="flex items-center gap-4 border-t border-outline-gray-1 px-4 py-2.5 text-xs text-ink-gray-4"
      >
        <span
          v-for="(hint, index) in hints"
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
import { Button, ScrollArea } from 'frappe-ui'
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
  closeCommandPalette,
  commandPaletteBreadcrumbs,
  commandPaletteDepth,
  commandPaletteGroups,
  commandPaletteItems,
  commandPaletteLoading,
  commandPaletteOpen,
  commandPaletteQuery,
  commandPaletteSearching,
  runCommandPaletteItem,
} from '@/composables/useCommandPalette'

const inputRef = ref(null)

const currentStep = computed(() => commandPaletteBreadcrumbs.value.at(-1))

// Never re-key the Combobox: headlessui selects the active option on blur.
watch(
  [commandPaletteOpen, commandPaletteDepth, () => askFlow.open],
  () =>
    nextTick(() => {
      const input = inputRef.value?.$el
      if (!input || askFlow.open) return
      input.value = commandPaletteQuery.value
      input.focus()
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

const hints = computed(() => [
  { keys: ['↑', '↓'], label: 'Navigate' },
  { keys: ['↵'], label: 'Select' },
  ...(askRow.value ? [{ keys: ['Tab'], label: 'Ask Flow' }] : []),
  ...(currentStep.value ? [{ keys: ['⌫'], label: 'Back' }] : []),
  {
    keys: ['esc'],
    label: currentStep.value ? 'Back' : 'Close',
    trailing: true,
  },
])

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

function onInput(event) {
  commandPaletteQuery.value = event.target.value
}

function clearQuery() {
  commandPaletteQuery.value = ''
  const input = inputRef.value?.$el
  if (input) input.value = ''
}

function onPhoneBack() {
  if (!backCommandPalette()) closeCommandPalette()
}

// headlessui also selects the active option when the input loses focus, as it
// does when the Flow answer takes over
function onSelection(command) {
  if (command && !askFlow.open) runCommandPaletteItem(command)
}

// With nothing to pick, headlessui's Enter would clear the typed text.
function onEnter(event) {
  if (listedItems.value.length) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

function onBackspace(event) {
  if (event.currentTarget.value || !commandPaletteDepth.value) return
  event.preventDefault()
  backCommandPalette()
}

function onEscape(event) {
  if (!commandPaletteDepth.value) return
  event.preventDefault()
  event.stopPropagation()
  backCommandPalette()
}

// Tab opens the Flow card at once, so the dialog's focus trap must not see this
// Tab too: it would take the card's input for the last stop and wrap to the first.
function onTab(event) {
  if (askRow.value) {
    event.preventDefault()
    event.stopPropagation()
    runCommandPaletteItem(askRow.value)
  } else if (askFlow.session && !commandPaletteQuery.value.trim()) {
    event.preventDefault()
    event.stopPropagation()
    showAskFlow()
  }
}
</script>
