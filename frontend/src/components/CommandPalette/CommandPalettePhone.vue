<!-- The palette on a phone: a full-screen layer with 48 px rows. Before any text it lists Recent, the page's top actions and More; a long list opens as a level with its own title bar, a short pick list as a bottom sheet. -->
<template>
  <FlowChatCard v-if="askFlow.open" surface="palette" />
  <!-- hidden, not removed: re-mounting the Combobox re-selects its active option -->
  <div v-show="!askFlow.open" class="flex min-h-0 flex-1 flex-col">
    <Combobox
      as="div"
      class="crm-command-palette flex min-h-0 flex-1 flex-col"
      nullable
      @update:model-value="onSelection"
    >
      <div
        v-if="level"
        class="flex h-14 shrink-0 items-center gap-1 border-b border-outline-gray-1 pe-4 ps-1"
      >
        <Button
          variant="ghost"
          size="lg"
          icon="lucide-arrow-left"
          class="!size-11 shrink-0"
          :aria-label="__('Back')"
          @mousedown.prevent
          @click="backCommandPalette"
        />
        <h2 class="truncate text-xl font-semibold text-ink-gray-9">
          {{ __(level.title) }}
        </h2>
      </div>
      <!-- the input stays in this bar: moving it would re-mount it -->
      <div
        class="flex h-14 shrink-0 items-center gap-1 border-b border-outline-gray-1 pe-1"
        :class="level ? 'ps-4' : 'ps-1'"
      >
        <LucideSearch
          v-if="level"
          class="size-4.5 shrink-0 text-ink-gray-4"
          aria-hidden="true"
        />
        <Button
          v-else
          variant="ghost"
          size="lg"
          icon="lucide-arrow-left"
          class="!size-11 shrink-0"
          :aria-label="__('Close search')"
          @mousedown.prevent
          @click="onBack"
        />
        <!-- the chip leaves the scope; it has no x of its own -->
        <button
          v-if="scope && !level"
          type="button"
          class="me-1 shrink-0"
          :aria-label="__('Search all records')"
          @mousedown.prevent
          @click="clearCommandPaletteScope"
        >
          <Badge :label="getDoctypeLabel(scope)" variant="outline" size="lg" />
        </button>
        <!-- 17 px: iOS zooms in on a field under 16 px -->
        <ComboboxInput
          ref="inputRef"
          :display-value="() => commandPaletteQuery"
          :placeholder="placeholder"
          class="h-11 w-full min-w-0 border-none bg-transparent pe-2 text-xl text-ink-gray-8 placeholder-ink-gray-4 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
          :class="level ? 'ps-3' : 'ps-0'"
          autofocus
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="search"
          @input="onInput"
          @keydown.backspace="onBackspace"
          @keydown.esc="onEscape"
          @keydown.enter.capture="onEnter"
        />
        <Button
          v-if="clearTarget"
          variant="ghost"
          size="lg"
          icon="lucide-x"
          class="shrink-0"
          :aria-label="
            clearTarget === 'text' ? __('Clear') : __('Search all records')
          "
          @mousedown.prevent
          @click="onClear"
        />
      </div>
      <CurrentFlowChat v-if="askFlow.session && !level" :show-key="false" />

      <ScrollArea
        ref="listArea"
        class="min-h-0 flex-1"
        viewportClass="crm-command-palette-list pb-4"
      >
        <ComboboxOptions static :hold="true">
          <div
            v-if="isHeld || !hasResults"
            class="flex flex-col items-center py-12 text-ink-gray-4"
          >
            <component
              :is="isHeld ? LucideLoaderCircle : emptyIcon"
              class="mb-2.5 size-8 opacity-40"
              :class="{ 'animate-spin': isHeld || isBusy }"
            />
            <span class="text-lg">
              {{ isHeld ? __('Loading...') : emptyMessage }}
            </span>
          </div>
          <template v-if="!isHeld">
            <div v-for="group in shownGroups" :key="group.title">
              <CommandPaletteRow
                v-if="noteRow && group.name === 'Records'"
                :command="noteRow"
                :active="false"
                touch
              />
              <div
                v-if="group.title"
                class="flex items-center gap-1.5 px-4 pb-1.5 pt-5 text-sm font-medium text-ink-gray-5"
              >
                {{ __(group.title) }}
                <LucideLoaderCircle
                  v-if="isRefreshing(group)"
                  class="size-3.5 animate-spin"
                  :aria-label="__('Searching...')"
                />
              </div>
              <ComboboxOption
                v-for="item in group.items"
                :key="item.id"
                v-slot="{ active }"
                :value="item"
                :class="item.disabled ? 'cursor-default' : 'cursor-pointer'"
                :disabled="item.disabled"
              >
                <CommandPaletteRow
                  :command="item"
                  :active="active"
                  :query="commandPaletteQuery"
                  :href="hrefOf(item)"
                  touch
                  @drill="onDrill"
                />
              </ComboboxOption>
            </div>
          </template>
        </ComboboxOptions>
      </ScrollArea>
    </Combobox>
  </div>
  <CommandPalettePhoneSheet
    v-model:open="sheetOpen"
    :title="sheet.title"
    :commands="sheet.commands"
    @pick="onSheetPick"
  />
</template>

<script setup>
import {
  Combobox,
  ComboboxInput,
  ComboboxOption,
  ComboboxOptions,
} from '@headlessui/vue'
import { Badge, Button, ScrollArea } from 'frappe-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { getDoctypeLabel } from '@/utils/doctypeRoutes'
import LucideLoaderCircle from '~icons/lucide/loader-circle'
import LucideSearch from '~icons/lucide/search'
import FlowChatCard from '@/components/FlowChat/FlowChatCard.vue'
import { askFlow, hideAskFlow } from '@/components/FlowChat/askFlow'
import { useBackClose } from '@/composables/phone'
import {
  backCommandPalette,
  clearCommandPaletteScope,
  closeCommandPalette,
  commandPaletteCorrection,
  commandPaletteDepth,
  commandPaletteGroups,
  commandPaletteLevel as level,
  commandPaletteLoading,
  commandPaletteOpen,
  commandPalettePinned,
  commandPaletteQuery,
  commandPaletteScope as scope,
  commandPaletteWarming,
  openChildren,
  openCommandPaletteLevel,
  runCommandPaletteItem,
} from '@/composables/useCommandPalette'
import CurrentFlowChat from './CurrentFlowChat.vue'
import CommandPalettePhoneSheet from './CommandPalettePhoneSheet.vue'
import CommandPaletteRow from './CommandPaletteRow.vue'
import { scopePlaceholder } from './paletteScope'
import { correctionNote } from './recordRows'
import {
  getClearTarget,
  getPhoneEmptyGroups,
  getPhoneResultGroups,
  isSheetList,
} from './phoneLayout'
import { hrefOf, isRefreshing, usePaletteInput } from './usePaletteInput'

const {
  inputRef,
  listArea,
  focusInput,
  isBusy,
  emptyIcon,
  emptyMessage,
  askRow,
  onInput,
  clearQuery,
  onBackspace,
  onEscape,
} = usePaletteInput()

// The Flow answer fills the layer, so Back returns to the search; Back leaves a level.
useBackClose(() => askFlow.open, hideAskFlow)
useBackClose(
  () => commandPaletteOpen.value && commandPaletteDepth.value > 0,
  backCommandPalette,
)

const noteRow = computed(() => correctionNote(commandPaletteCorrection.value))

const placeholder = computed(() => {
  if (level.value) return __(level.value.placeholder || 'Search')
  if (scope.value) return scopePlaceholder(scope.value)
  return __('Search records or ask')
})

const shownGroups = computed(() => {
  const groups = commandPaletteGroups.value
  if (level.value) return groups
  if (!commandPaletteQuery.value.trim() && !scope.value)
    return getPhoneEmptyGroups(groups)
  return getPhoneResultGroups(groups, {
    ask: askRow.value,
    find: commandPalettePinned.value[0],
    scope: scope.value,
  })
})

// Recent goes first, so the list waits for it on the first open rather than jump down
const isHeld = computed(
  () =>
    commandPaletteLoading.value ||
    (commandPaletteWarming.value &&
      !level.value &&
      !scope.value &&
      !commandPaletteQuery.value.trim()),
)

const shownItems = computed(() =>
  shownGroups.value.flatMap((group) => group.items),
)

// Ask Flow and See all are always there for typed text: the message says nothing matched.
const hasResults = computed(() =>
  shownItems.value.some(
    (item) => item.id !== 'ask-flow' && item.id !== 'find-in-list',
  ),
)

const clearTarget = computed(() =>
  getClearTarget(commandPaletteQuery.value, level.value ? null : scope.value),
)

function onClear() {
  if (clearTarget.value === 'text') clearQuery()
  else clearCommandPaletteScope()
  focusInput()
}

function onBack() {
  if (!clearCommandPaletteScope()) closeCommandPalette()
}

// headlessui also selects the active option when the input loses focus, as it
// does when a sheet takes it or the Flow answer takes over: only a row still
// listed runs, and none while a sheet is open
function onSelection(command) {
  if (!command || askFlow.open || sheetOpen.value) return
  if (shownItems.value.some((item) => item.id === command.id)) run(command)
}

function run(command) {
  if (command.children && !command.disabled) return openStep(command)
  runCommandPaletteItem(command)
}

// With nothing to pick, headlessui's Enter would clear the typed text.
function onEnter(event) {
  if (shownItems.value.length) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

const sheet = ref({ title: '', commands: [] })
const sheetOpen = ref(false)
let picked = false

/** A row's children: a short pick list in a sheet, else a level. */
function openStep(command) {
  if (commandPaletteLoading.value) return
  return openChildren(command, (step, children) => {
    if (!isSheetList(step, children))
      return openCommandPaletteLevel(step, children)
    sheet.value = { title: __(step.title), commands: children }
    picked = false
    sheetOpen.value = true
  })
}

function onDrill(tab) {
  if (tab.command) openStep(tab.command)
  else tab.run()
}

function onSheetPick(command) {
  picked = true
  sheetOpen.value = false
  run(command)
}

// a sheet closed without a pick gives the field its focus back
watch(sheetOpen, (open) => {
  if (!open && !picked) nextTick(focusInput)
})
</script>
