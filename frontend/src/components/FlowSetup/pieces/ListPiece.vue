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

    <PieceActions
      class="mt-4"
      :primary="{
        label: isApplied ? __('Save changes') : list.applyLabel(),
        loading: saving,
        disabled: !canSave,
        onClick: apply,
      }"
      :disabled="saving"
    />
  </div>
</template>

<script setup>
import ChoiceList from './ChoiceList.vue'
import PieceActions from './PieceActions.vue'
import { useStep } from '../useStep'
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
import { Tooltip, call } from 'frappe-ui'
import { computed, onMounted, ref, watch } from 'vue'

/*
 * Lead statuses, lead sources or lost reasons: the open piece's key picks the list (lists.js).
 * The draft starts from the saved rows; Flow's last fill rebases it, so Undo goes back to that.
 * Left without saving, Flow is told the saved rows again.
 */
const step = useStep({
  draft: (setup, { key, drafted }) =>
    drafted ?? getSavedChips(getSavedList(setup.status.data, key).open),
  fill: takeFill,
  restore: () => (setupPreview.lists[key] = getPreviewRows(base)),
})
const {
  setup,
  state,
  preview: setupPreview,
  key,
  isApplied,
  isEdited,
  saving,
  draft: chips,
} = step
const list = LISTS[key]

// what the site holds: after a save, Apply again starts from it
const saved = ref(getSavedList(setup.status.data, key))
const base = getSavedChips(saved.value.open)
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

// the preview draws the list from here, and Flow reads it (the step's toFlow)
watch(chips, (rows) => (setupPreview.lists[key] = getPreviewRows(rows)), {
  immediate: true,
  deep: true,
})

/* The list as its menu shows it: the draft's rows, then the closed rows it keeps. */
function getPreviewRows(rows) {
  const shades = list.ordered
    ? getChipColors(rows, saved.value.open, list.palette)
    : new Map()
  const open = rows
    .filter((chip) => chip.label.trim())
    .map((chip) => ({ label: chip.label.trim(), color: shades.get(chip.id) }))
  const closed = saved.value.closed.map((row) => ({
    label: row.name,
    color: row.color,
    closed: true,
  }))
  return [...open, ...closed]
}

/* Flow's fill, from a typed list or its own draft; its draft never undoes the user's edits. */
function takeFill(prefill) {
  if (drafting.value && isEdited.value) return
  // rows the fill leaves as they are stay put: no remount, no fade
  const filled = getListChips(prefill[key] ?? [], saved.value, chips.value)
  if (filled.length) step.rebase(filled)
}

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
}

function apply() {
  if (!canSave.value) return
  if (step.isReview) return step.review.save(chips.value)
  return step.run(async () => {
    const result = await call('crm.api.setup.save_choice_list', {
      choice_list: key,
      rows: getRowsToSave(chips.value),
    })
    if (key === 'lead_statuses') statusesStore().leadStatuses.reload()
    step.keep()
    saved.value = getSavedList({ [key]: result.rows }, key)
    step.rebase(getSavedChips(saved.value.open))
    await step.finish({ line: getAppliedLine(result) })
  })
}

function getAppliedLine(result) {
  const head = isApplied ? list.updated() : list.applied()
  const line = `${head} · ${list.count(result.rows.length)}`
  const moved = result.moved.reduce((sum, move) => sum + move.records, 0)
  return moved ? `${line} · ${list.moved(moved)}` : line
}
</script>
