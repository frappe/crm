<template>
  <div class="pt-2.5">
    <ChoiceList
      :label="__('Deal stages')"
      :rows="chips"
      :colors="colors"
      can-drag
      :add-label="__('Add stage')"
      :placeholder="__('Stage name')"
      :item-label="(index) => __('Deal stage {0}', [index])"
      :max="MAX_STAGES"
      :disabled="saving"
      @change="setChips"
    />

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
import ChoiceList from './ChoiceList.vue'
import PieceActions from './PieceActions.vue'
import Link from '@/components/Controls/Link.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { getRowsToSave, getSavedChips, isSameDraft } from './choiceList'
import {
  getBoard,
  getMoveLine,
  getMoves,
  getSavedStages,
  getStageChips,
  getStageColors,
} from './stages'
import { statusesStore } from '@/stores/statuses'
import { parseColor } from '@/utils'
import { Button, Tooltip, call, toast } from 'frappe-ui'
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const MAX_STAGES = 50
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
let done = false
const boardAtOpen = setupPreview.stages

const moves = computed(() => getMoves(chips.value, saved.value.open))
const colors = computed(() => getStageColors(chips.value, saved.value.open))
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
    const filled = getStageChips(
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

function setChips(list) {
  chips.value = list
  isEdited.value = true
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
      stages: getRowsToSave(chips.value),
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
        deal_stages: getRowsToSave(chips.value).map((stage) => stage.label),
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
