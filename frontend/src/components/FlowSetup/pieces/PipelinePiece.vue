<template>
  <div ref="root" class="pt-2.5">
    <div class="flex items-start gap-3 py-1.5">
      <span
        class="flex h-7 w-24 shrink-0 items-center text-base text-ink-gray-5"
      >
        {{ __('Deal stages') }}
      </span>
      <TransitionGroup
        tag="div"
        class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-2"
        :move-class="MOVE"
        :enter-active-class="ENTER"
        enter-from-class="scale-95 opacity-0"
      >
        <div
          v-for="(chip, index) in chips"
          :key="chip.id"
          class="group flex items-center gap-1.5"
          @dragover.prevent
          @drop.prevent="drop(index)"
        >
          <span
            v-if="index > 0"
            class="lucide-chevron-right size-3.5 text-ink-gray-4 rtl:rotate-180"
            aria-hidden="true"
          />
          <TextInput
            class="fill-part rounded-4"
            :model-value="chip.label"
            :style="{ width: getChipWidth(chip.label) }"
            :data-chip="chip.id"
            :aria-label="__('Deal stage {0}', [index + 1])"
            :disabled="saving"
            @update:model-value="rename(chip, $event)"
            @keydown="onKey($event, chip, index)"
            @blur="dropIfEmpty(chip)"
          >
            <template #prefix>
              <span
                class="lucide-grip-vertical size-3.5 cursor-grab text-ink-gray-4"
                draggable="true"
                :title="__('Drag to reorder')"
                @dragstart="dragStart($event, index)"
                @dragend="dragging = null"
              />
            </template>
            <template #suffix>
              <Button
                variant="ghost"
                size="sm"
                icon="lucide-x"
                class="-me-1.5"
                :class="REVEAL"
                :aria-label="__('Remove {0}', [chip.label])"
                :disabled="saving"
                @click="remove(chip)"
              />
            </template>
          </TextInput>
        </div>
        <span key="closed" class="flex items-center gap-1.5">
          <template v-for="stage in saved.closed" :key="stage.name">
            <span
              class="lucide-chevron-right size-3.5 text-ink-gray-4 rtl:rotate-180"
              aria-hidden="true"
            />
            <Tooltip :text="__('Every pipeline ends in Won or Lost')">
              <Badge
                size="lg"
                :theme="stage.type === 'Won' ? 'green' : 'red'"
                :label="stage.name"
              />
            </Tooltip>
          </template>
        </span>
        <Button
          key="add"
          variant="ghost"
          icon-left="lucide-plus"
          :label="__('Add')"
          :aria-label="__('Add a deal stage')"
          :disabled="saving || chips.length >= MAX_STAGES"
          @click="add"
        />
      </TransitionGroup>
    </div>

    <div class="flex min-h-10 items-center gap-3 py-1.5">
      <span class="w-24 shrink-0 text-base text-ink-gray-5">
        {{ __('Currency') }}
      </span>
      <span
        v-if="savedCurrency"
        class="flex items-center gap-1.5 text-base text-ink-gray-8"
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
import Link from '@/components/Controls/Link.vue'
import {
  getBoard,
  getChipsFromLabels,
  getMoveLine,
  getMoves,
  getSavedChips,
  getSavedStages,
  getStagesToSave,
  isSameDraft,
  newChip,
} from './stages'
import { statusesStore } from '@/stores/statuses'
import { Badge, Button, TextInput, Tooltip, call, toast } from 'frappe-ui'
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
// the remove button shows on the chip's hover or focus
const REVEAL =
  'opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100'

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
const dragging = ref(null)
const root = ref(null)
let done = false
const boardAtOpen = setupPreview.stages

const moves = computed(() => getMoves(chips.value, saved.value.open))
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
    const filled = getChipsFromLabels(
      prefill.deal_stages ?? [],
      saved.value.open,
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

function dropIfEmpty(chip) {
  if (!chip.label.trim() && chips.value.length > 1) remove(chip)
}

async function add() {
  const chip = newChip()
  chips.value = [...chips.value, chip]
  edited()
  await nextTick()
  const field = root.value?.querySelector(`[data-chip="${chip.id}"]`)
  ;(field?.matches('input') ? field : field?.querySelector('input'))?.focus()
}

function shift(from, to) {
  if (to < 0 || to >= chips.value.length || from === to) return
  const list = [...chips.value]
  list.splice(to, 0, list.splice(from, 1)[0])
  chips.value = list
  edited()
}

function onKey(event, chip, index) {
  if (event.key === 'Enter') event.target.blur()
  else if (event.key === 'Backspace' && !chip.label && chips.value.length > 1)
    remove(chip)
  else if (event.altKey && event.key === 'ArrowLeft') shift(index, index - 1)
  else if (event.altKey && event.key === 'ArrowRight') shift(index, index + 1)
}

function dragStart(event, index) {
  dragging.value = index
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', chips.value[index].label)
}

function drop(index) {
  if (dragging.value != null) shift(dragging.value, index)
  dragging.value = null
}

function undo() {
  chips.value = copy(base.value)
  isEdited.value = false
}

function copy(list) {
  return list.map((chip) => ({ ...chip }))
}

/* A chip is as wide as its text, plus the grip and the remove button. */
let pen = null
function getChipWidth(text) {
  pen ??= document.createElement('canvas').getContext('2d')
  pen.font = `14px ${getComputedStyle(document.body).fontFamily}`
  const width = Math.ceil(pen.measureText(text || '').width) + 4
  return `${Math.max(width, 32) + 66}px`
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
