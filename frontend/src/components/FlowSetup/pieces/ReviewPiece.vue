<template>
  <!-- the drafted parts, one row each; a row opens its step's own piece in place, on the draft -->
  <div class="pt-2">
    <div class="-mx-2 flex flex-col">
      <template v-for="row in rows" :key="row.key">
        <!-- a native button around the row, as in PieceChoices: `as="button"` would resolve to frappe-ui's Button -->
        <button
          type="button"
          class="group rounded-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
          :aria-expanded="opened === row.key"
          :disabled="state.busy"
          @click="toggle(row.key)"
        >
          <DraftRow
            :icon="row.icon"
            :label="row.label"
            :line="opened === row.key ? '' : row.line"
            hover
          >
            <!-- lg, and the chat's 14px: the row's only coloured word -->
            <Badge
              v-if="row.isGuess && opened !== row.key"
              size="lg"
              class="!text-base"
              theme="amber"
              :label="__('Check')"
            />
            <span
              class="lucide-chevron-right size-4 text-ink-gray-5 transition-transform rtl:rotate-180"
              :class="opened === row.key && '!rotate-90'"
              aria-hidden="true"
            />
          </DraftRow>
        </button>
        <!-- the piece lines up with the row's label -->
        <div v-if="opened === row.key" class="pb-4 pe-2 ps-8">
          <component :is="getPiece(row.key).piece" :key="row.key" />
        </div>
      </template>
    </div>

    <template v-if="needsYou.length">
      <h3 class="flex h-10 items-center pt-2 text-base text-ink-gray-5">
        {{ __('Needs you') }}
      </h3>
      <div class="-mx-2 flex flex-col">
        <DraftRow
          v-for="row in needsYou"
          :key="row.key"
          :icon="row.icon"
          :label="row.label"
          :line="row.line"
        >
          <Button
            variant="subtle"
            :label="row.action"
            :disabled="state.busy"
            @click="setup.openFromReview(row.key)"
          />
        </DraftRow>
      </div>
    </template>

    <!-- the screen's one solid button: away while a row's piece shows its own -->
    <PieceActions
      v-if="!opened"
      class="mt-4"
      :primary="{
        label: __('Continue'),
        loading: step.isWorking.value,
        onClick: () => step.finish(),
      }"
      no-leave
    />
  </div>
</template>

<script setup>
import DraftRow from './review/DraftRow.vue'
import PieceActions from './PieceActions.vue'
import { getNeedsYouRows, getReviewRows } from './review/reviewRows'
import { getPiece } from '../steps'
import { useStep } from '../useStep'
import { Badge, Button } from 'frappe-ui'
import { computed } from 'vue'

/*
 * The describe-first path's end (#4363): what Flow drafted, from the stored
 * draft. Saving a row's piece writes only its draft part, marked edited.
 * Continue goes on to the next step until "Set up my CRM" lands (#4364).
 */
const step = useStep()
const { setup, state } = step

const parts = computed(() => setup.draft.data?.parts ?? {})
const rows = computed(() => getReviewRows(parts.value))
const needsYou = computed(() => getNeedsYouRows(state.steps, parts.value))
const opened = computed(() => state.open?.review ?? null)

function toggle(key) {
  if (opened.value === key) setup.closeReviewRow()
  else setup.openReviewRow(key)
}

setup.loadDraft()
</script>
