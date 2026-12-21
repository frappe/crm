<template>
  <div ref="root" class="pt-2.5">
    <div class="flex items-start gap-3 py-1.5">
      <span
        class="flex h-9 w-24 shrink-0 items-center text-base text-ink-gray-5"
      >
        {{ __('Deal stages') }}
      </span>
      <div class="flex min-w-0 max-w-[280px] flex-1 flex-col">
        <ActionContextMenu :groups="menuGroups">
          <TransitionGroup
            tag="div"
            class="flex w-full flex-col"
            role="list"
            :move-class="MOVE"
            :enter-active-class="ENTER"
            enter-from-class="opacity-0"
          >
            <div
              v-for="(chip, index) in chips"
              :key="chip.id"
              role="listitem"
              class="group -mx-2 flex h-9 items-center gap-2 rounded-4 px-2 transition-colors duration-150 motion-reduce:transition-none"
              :class="[
                draggedId === chip.id && 'bg-surface-gray-2',
                editingId === chip.id ? 'cursor-default' : 'cursor-grab',
              ]"
              :draggable="editingId !== chip.id && !saving"
              @dragstart="dragStart($event, chip)"
              @dragover.prevent="dragOver($event, index)"
              @drop.prevent="draggedId = null"
              @dragend="draggedId = null"
              @contextmenu="menuIndex = index"
            >
              <IndicatorIcon
                class="shrink-0"
                :class="parseColor(colors.get(chip.id))"
                aria-hidden="true"
              />
              <!-- at rest the name is not a field, so a drag or a right-click lands on the row -->
              <span
                class="flex min-w-0 flex-1"
                :class="editingId !== chip.id && 'cursor-text'"
                @click="focusChip(chip)"
              >
                <TextInput
                  variant="ghost"
                  class="fill-part -ms-[9px] min-w-0 flex-1 rounded-4 border border-transparent focus-within:border-outline-gray-4 focus-within:shadow-sm"
                  :class="editingId !== chip.id && 'pointer-events-none'"
                  :model-value="chip.label"
                  :placeholder="__('Stage name')"
                  :data-chip="chip.id"
                  :aria-label="__('Deal stage {0}', [index + 1])"
                  :readonly="saving"
                  @update:model-value="rename(chip, $event)"
                  @focus="editingId = chip.id"
                  @blur="stopEditing(chip)"
                  @keydown="onKey($event, chip, index)"
                />
              </span>
              <Button
                variant="ghost"
                icon="lucide-x"
                class="-me-1.5"
                :class="REVEAL"
                :aria-label="__('Remove {0}', [chip.label])"
                :disabled="saving"
                @click="remove(chip)"
              />
            </div>
          </TransitionGroup>
        </ActionContextMenu>
        <div class="pt-1">
          <Button
            variant="subtle"
            icon-left="lucide-plus"
            :label="__('Add stage')"
            :disabled="saving || chips.length >= MAX_STAGES"
            @click="add"
          />
        </div>
      </div>
    </div>

    <div class="flex min-h-10 items-center gap-3 py-1.5">
      <span class="w-24 shrink-0 text-base text-ink-gray-5">
        {{ __('Ends in') }}
      </span>
      <Tooltip :text="__('Every pipeline ends in Won or Lost')">
        <span class="flex items-center gap-5 text-base text-ink-gray-8">
          <span
            v-for="stage in saved.closed"
            :key="stage.name"
            class="flex items-center gap-2"
          >
            <IndicatorIcon
              :class="parseColor(stage.color)"
              aria-hidden="true"
            />
            {{ stage.name }}
          </span>
        </span>
      </Tooltip>
    </div>

    <div class="flex min-h-10 items-center gap-3 py-1.5">
      <span class="w-24 shrink-0 text-base text-ink-gray-5">
        {{ __('Currency') }}
      </span>
      <span
        v-if="savedCurrency"
        class="flex items-center gap-2 text-base text-ink-gray-8"
      >
        <span class="lucide-lock size-4 text-ink-gray-5" aria-hidden="true" />
        {{ savedCurrency }}
      </span>
      <template v-else>
        <Link
          v-model="currency"
          class="fill-part w-36 rounded-4"
          doctype="Currency"
          :filters="{ enabled: 1 }"
          :placeholder="__('Pick one')"
          :sheet-title="__('Currency')"
        />
        <span class="text-base text-ink-gray-5">
          {{ __('Fixed once applied') }}
        </span>
      </template>
    </div>

    <p
      v-for="move in moves"
      :key="move.status"
      class="flex items-center gap-1.5 py-1 text-p-base text-ink-gray-6"
    >
      <span
        class="lucide-arrow-right size-4 shrink-0 text-ink-gray-5 rtl:rotate-180"
        aria-hidden="true"
      />
      {{ getMoveLine(move) }}
    </p>

    <PieceActions class="mt-4">
      <Button
        variant="solid"
        :label="isApplied ? __('Save changes') : __('Apply pipeline')"
        :loading="saving"
        :disabled="!canSave"
        @click="apply"
      />
      <Button
        v-if="isEdited"
        variant="ghost"
        :label="__('Undo my changes')"
        :disabled="saving"
        @click="undo"
      />
      <Button
        variant="ghost"
        :label="isApplied ? __('Keep it as it was') : __('Not now')"
        :disabled="saving"
        @click="setup.cancelChange(isApplied ? undefined : __('Not now'))"
      />
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import Link from '@/components/Controls/Link.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import {
  getBoard,
  getChipColors,
  getChipsFromLabels,
  getMoveLine,
  getMovedChips,
  getMoves,
  getSavedChips,
  getSavedStages,
  getStagesToSave,
  isSameDraft,
  newChip,
} from './stages'
import { statusesStore } from '@/stores/statuses'
import { parseColor } from '@/utils'
import { Button, TextInput, Tooltip, call, toast } from 'frappe-ui'
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'

const MAX_STAGES = 50
const MOVE =
  'transition-transform duration-200 ease-in-out motion-reduce:transition-none'
const ENTER =
  'transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none'
// the remove button shows on the row's hover or focus, always on a touch screen
const REVEAL =
  'opacity-0 transition-opacity duration-150 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 motion-reduce:transition-none'

const setup = inject('flowSetup')
const { state, setupPreview } = setup
const { dealStatuses } = statusesStore()

// applied before: Change on its folded row, not the first open from Ready
const isApplied = state.steps.pipeline === 'done'
// what the site holds: after a save, Apply again starts from it
const saved = ref(getSavedStages(setup.status.data))
const savedCurrency = ref(setup.status.data?.currency || '')
// what the piece opened with, or Flow's last fill: Undo goes back to it
const base = ref(getSavedChips(saved.value.open))
const chips = ref(copy(base.value))
const currency = ref(savedCurrency.value || window.sysdefaults?.currency || '')
const isEdited = ref(false)
const saving = ref(false)
const drafting = ref(false)
const draggedId = ref(null)
const editingId = ref(null)
const menuIndex = ref(0)
const root = ref(null)
let done = false
const boardAtOpen = setupPreview.stages

const moves = computed(() => getMoves(chips.value, saved.value.open))
const colors = computed(() => getChipColors(chips.value, saved.value.open))
const menuGroups = computed(() => {
  const index = menuIndex.value
  const chip = chips.value[index]
  if (!chip || saving.value) return []
  const last = chips.value.length - 1
  return [
    {
      items: [
        {
          label: __('Rename'),
          icon: 'lucide-pencil',
          onClick: () => setTimeout(() => focusChip(chip)),
        },
        {
          label: __('Move up'),
          icon: 'lucide-arrow-up',
          shortcut: 'Alt+ArrowUp',
          disabled: index === 0,
          onClick: () => shift(index, index - 1),
        },
        {
          label: __('Move down'),
          icon: 'lucide-arrow-down',
          shortcut: 'Alt+ArrowDown',
          disabled: index === last,
          onClick: () => shift(index, index + 1),
        },
      ],
    },
    {
      items: [
        {
          label: __('Remove'),
          icon: 'lucide-trash-2',
          theme: 'red',
          onClick: () => remove(chip),
        },
      ],
    },
  ]
})
const canSave = computed(
  () =>
    !saving.value &&
    chips.value.some((chip) => chip.label.trim()) &&
    (!isApplied || !isSameDraft(chips.value, getSavedChips(saved.value.open))),
)

watch(chips, (list) => (setupPreview.stages = getBoard(list, saved.value)), {
  immediate: true,
  deep: true,
})

/* Flow's fill, from a typed list or its website draft; its draft never undoes the user's edits. */
watch(
  () => state.open?.prefill,
  (prefill) => {
    if (!prefill || (drafting.value && isEdited.value)) return
    // rows the fill leaves as they are stay put: no remount, no fade
    const filled = getChipsFromLabels(
      prefill.deal_stages ?? [],
      saved.value.open,
      chips.value,
    )
    if (filled.length) {
      base.value = filled
      chips.value = copy(base.value)
      isEdited.value = false
    }
    if (prefill.currency && !savedCurrency.value)
      currency.value = String(prefill.currency).toUpperCase()
  },
  { immediate: true },
)

onMounted(draftFromWebsite)

/* Once per open, while the user can already edit: Flow drafts stages from the website read earlier. */
async function draftFromWebsite() {
  if (isApplied || state.steps.website !== 'done') return
  const name = setupPreview.brand.name || ''
  const site =
    setupPreview.brand.website || setup.status.data?.suggested_website || ''
  if (!name && !site) return
  const business = [name, site && `(${site})`].filter(Boolean).join(' ')
  drafting.value = true
  try {
    await setup.draftPiece(
      'pipeline',
      `Draft deal stages that fit my business, ${business}, in the pipeline piece. Leave out Won and Lost: the piece adds them.`,
    )
  } finally {
    drafting.value = false
  }
}

function edited() {
  isEdited.value = true
}

function rename(chip, label) {
  chip.label = label
  edited()
}

function remove(chip) {
  chips.value = chips.value.filter((entry) => entry !== chip)
  edited()
}

function stopEditing(chip) {
  editingId.value = null
  if (!chip.label.trim() && chips.value.length > 1) remove(chip)
}

function focusChip(chip) {
  if (saving.value) return
  const field = root.value?.querySelector(`[data-chip="${chip.id}"]`)
  ;(field?.matches('input') ? field : field?.querySelector('input'))?.focus()
}

async function add() {
  const chip = newChip()
  chips.value = [...chips.value, chip]
  edited()
  await nextTick()
  focusChip(chip)
}

/* Moving a row in the DOM blurs its field, so a keyboard move focuses it again. */
async function shift(from, to, refocus = false) {
  const list = getMovedChips(chips.value, from, to)
  if (!list) return
  const chip = chips.value[from]
  chips.value = list
  edited()
  if (!refocus) return
  await nextTick()
  focusChip(chip)
}

function onKey(event, chip, index) {
  if (event.key === 'Enter') event.target.blur()
  else if (event.key === 'Backspace' && !chip.label && chips.value.length > 1)
    remove(chip)
  else if (event.altKey && event.key === 'ArrowUp') {
    event.preventDefault()
    shift(index, index - 1, true)
  } else if (event.altKey && event.key === 'ArrowDown') {
    event.preventDefault()
    shift(index, index + 1, true)
  }
}

// the row itself moves as it is dragged, so the browser's drag image is hidden
let blank = null
function dragStart(event, chip) {
  draggedId.value = chip.id
  blank ??= Object.assign(new Image(), {
    src: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
  })
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', chip.label)
  event.dataTransfer.setDragImage(blank, 0, 0)
}

/* The dragged row takes a row's place once the pointer passes that row's middle. */
function dragOver(event, index) {
  if (draggedId.value == null) return
  const from = chips.value.findIndex((chip) => chip.id === draggedId.value)
  if (from === index) return
  const box = event.currentTarget.getBoundingClientRect()
  const middle = box.top + box.height / 2
  if (
    (from < index && event.clientY > middle) ||
    (from > index && event.clientY < middle)
  )
    shift(from, index)
}

function undo() {
  chips.value = copy(base.value)
  isEdited.value = false
}

function copy(list) {
  return list.map((chip) => ({ ...chip }))
}

async function apply() {
  if (!canSave.value) return
  saving.value = true
  try {
    const result = await call('crm.api.setup.save_deal_stages', {
      stages: getStagesToSave(chips.value),
      currency: savedCurrency.value ? null : currency.value || null,
    })
    done = true
    dealStatuses.reload()
    saved.value = getSavedStages(result)
    savedCurrency.value = result.currency || ''
    base.value = getSavedChips(saved.value.open)
    chips.value = copy(base.value)
    isEdited.value = false
    setupPreview.stages = getBoard(chips.value, saved.value)
    await setup.finishPiece('pipeline', {
      line: getAppliedLine(result),
      applying: __('Applying your pipeline'),
      saved: {
        deal_stages: getStagesToSave(chips.value).map((stage) => stage.label),
        currency: result.currency,
      },
    })
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not save. Try again.'))
  } finally {
    saving.value = false
  }
}

function getAppliedLine(result) {
  const count = result.deal_stages.length
  const line = isApplied
    ? __('Pipeline updated · {0} deal stages', [count])
    : __('Pipeline applied · {0} deal stages', [count])
  const moved = result.moved.reduce((sum, move) => sum + move.deals, 0)
  if (!moved) return line
  return moved === 1
    ? __('{0} · 1 deal moved', [line])
    : __('{0} · {1} deals moved', [line, moved.toLocaleString()])
}

// left without saving: the preview goes back to what it showed
onBeforeUnmount(() => {
  if (!done) setupPreview.stages = boardAtOpen
})
</script>
