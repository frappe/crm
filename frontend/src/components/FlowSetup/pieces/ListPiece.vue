<template>
  <div class="pt-2.5">
    <ChoiceList
      :label="list.label()"
      :rows="chips"
      :colors="colors"
      :can-drag="Boolean(list.ordered)"
      :locks="locks"
      :add-label="list.addLabel()"
      :placeholder="list.placeholder()"
      :item-label="list.itemLabel"
      :disabled="saving"
      @change="setChips"
    />

    <div
      v-for="end in ends"
      :key="end.type"
      class="flex min-h-10 items-center gap-3 py-1.5"
    >
      <span class="w-24 shrink-0 text-base text-ink-gray-5">
        {{ end.label() }}
      </span>
      <Tooltip :text="end.tooltip()">
        <span class="flex items-center gap-5 text-base text-ink-gray-8">
          <span
            v-for="row in end.rows"
            :key="row.name"
            class="flex items-center gap-2"
          >
            <IndicatorIcon :class="parseColor(row.color)" aria-hidden="true" />
            {{ row.name }}
          </span>
        </span>
      </Tooltip>
    </div>

    <p
      v-for="move in moves"
      :key="move.name"
      class="flex items-center gap-1.5 py-1 text-p-base text-ink-gray-6"
    >
      <span
        class="lucide-arrow-right size-4 shrink-0 text-ink-gray-5 rtl:rotate-180"
        aria-hidden="true"
      />
      {{ list.moveLine(move) }}
    </p>

    <PieceActions class="mt-4">
      <Button
        variant="solid"
        :label="isApplied ? __('Save changes') : list.applyLabel()"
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
import ChoiceList from './ChoiceList.vue'
import PieceActions from './PieceActions.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import {
  getChipColors,
  getRecordMoves,
  getRowsToSave,
  getSavedChips,
  isSameDraft,
} from './choiceList'
import {
  LISTS,
  getChannelsLine,
  getListChips,
  getLocks,
  getSavedList,
} from './lists'
import { statusesStore } from '@/stores/statuses'
import { parseColor } from '@/utils'
import { Button, Tooltip, call, toast } from 'frappe-ui'
import { computed, inject, onMounted, ref, watch } from 'vue'

/* Lead statuses, lead sources or lost reasons: the open piece's key picks the list (lists.js). */
const setup = inject('flowSetup')
const { state, setupPreview } = setup
const key = state.open.key
const list = LISTS[key]

// applied before: Change on its line, not the first open from Ready
const isApplied = state.steps[key] === 'done'
// what the site holds: after a save, Apply again starts from it
const saved = ref(getSavedList(setup.status.data, key))
// what the piece opened with, or Flow's last fill: Undo goes back to it
const base = ref(getSavedChips(saved.value.open))
const chips = ref(copy(base.value))
const isEdited = ref(false)
const saving = ref(false)
const drafting = ref(false)

const locks = computed(() => getLocks(saved.value.open))
const colors = computed(() =>
  list.ordered
    ? getChipColors(chips.value, saved.value.open, list.palette)
    : null,
)
// only an ordered list moves the records of a removed row; the others lock used rows
const moves = computed(() =>
  list.ordered
    ? getRecordMoves(chips.value, saved.value.open, (row) => row.records)
    : [],
)
const ends = computed(() =>
  (list.ends ?? [])
    .map((end) => ({
      ...end,
      rows: saved.value.closed.filter((row) => row.type === end.type),
    }))
    .filter((end) => end.rows.length),
)
const canSave = computed(
  () =>
    !saving.value &&
    chips.value.some((chip) => chip.label.trim()) &&
    (!isApplied || !isSameDraft(chips.value, getSavedChips(saved.value.open))),
)

// Flow reads the list it fills from here (setupAgent's getPieceState)
watch(
  chips,
  (rows) =>
    (setupPreview.lists[key] = rows
      .map((chip) => chip.label.trim())
      .filter(Boolean)),
  { immediate: true, deep: true },
)

/* Flow's fill, from a typed list or its own draft; its draft never undoes the user's edits. */
watch(
  () => state.open?.prefill,
  (prefill) => {
    if (!prefill || (drafting.value && isEdited.value)) return
    // rows the fill leaves as they are stay put: no remount, no fade
    const filled = getListChips(prefill[key] ?? [], saved.value, chips.value)
    if (!filled.length) return
    base.value = filled
    chips.value = copy(base.value)
    isEdited.value = false
  },
  { immediate: true },
)

onMounted(draftList)

/* Once per open, while the user can already edit: Flow drafts the list from the website and the lead channels. */
async function draftList() {
  if (isApplied) return
  const name = setupPreview.brand.name || ''
  const site =
    setupPreview.brand.website || setup.status.data?.suggested_website || ''
  const channels = key === 'lead_sources' ? getChannelsLine(state.steps) : ''
  const hasWebsite = state.steps.website === 'done' && (name || site)
  if (!hasWebsite && !channels) return
  const business =
    [name, site && `(${site})`].filter(Boolean).join(' ') || 'a small business'
  drafting.value = true
  try {
    await setup.draftPiece(key, list.draft({ business, channels }))
  } finally {
    drafting.value = false
  }
}

function setChips(rows) {
  chips.value = rows
  isEdited.value = true
}

function undo() {
  chips.value = copy(base.value)
  isEdited.value = false
}

function copy(rows) {
  return rows.map((chip) => ({ ...chip }))
}

async function apply() {
  if (!canSave.value) return
  saving.value = true
  try {
    const result = await call('crm.api.setup.save_choice_list', {
      choice_list: key,
      rows: getRowsToSave(chips.value),
    })
    if (key === 'lead_statuses') statusesStore().leadStatuses.reload()
    saved.value = getSavedList({ [key]: result.rows }, key)
    base.value = getSavedChips(saved.value.open)
    chips.value = copy(base.value)
    isEdited.value = false
    await setup.finishPiece(key, { line: getAppliedLine(result) })
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not save. Try again.'))
  } finally {
    saving.value = false
  }
}

function getAppliedLine(result) {
  const head = isApplied ? list.updated() : list.applied()
  const line = `${head} · ${list.count(result.rows.length)}`
  const moved = result.moved.reduce((sum, move) => sum + move.records, 0)
  return moved ? `${line} · ${list.moved(moved)}` : line
}
</script>
