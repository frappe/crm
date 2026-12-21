<template>
  <div>
    <div v-if="piece.existing || isChange" :class="ROW">
      <span class="w-28 shrink-0 text-ink-gray-5">{{ __('Inbox') }}</span>
      <span class="min-w-0 flex-1 truncate text-ink-gray-8">
        {{ piece.account.email_id }}
      </span>
    </div>
    <div :class="ROW">
      <Switch
        v-model="piece.autoLead"
        size="md"
        :label="__('New senders become leads')"
      />
    </div>
    <div v-if="candidates.length" class="mt-5">
      <div :class="ROW">
        <Checkbox
          size="md"
          :label="__('Select all')"
          :model-value="count === candidates.length"
          :indeterminate="count > 0 && count < candidates.length"
          @update:model-value="tickAll"
        />
        <span class="ms-auto text-ink-gray-5">
          {{ __('{0} of {1} selected', [count, candidates.length]) }}
        </span>
      </div>
      <!-- a row is one tick target; the Checkbox inside only draws the state -->
      <div
        v-for="candidate in rows"
        :key="candidate.email"
        :class="LANES"
        class="cursor-pointer rounded text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
        role="checkbox"
        tabindex="0"
        :aria-checked="Boolean(piece.picked[candidate.email])"
        :aria-label="getSenderName(candidate)"
        @click="tick(candidate)"
        @keydown.space.prevent="tick(candidate)"
      >
        <Checkbox
          size="md"
          class="pointer-events-none"
          tabindex="-1"
          :model-value="Boolean(piece.picked[candidate.email])"
        />
        <Tooltip :text="candidate.email">
          <span class="truncate font-medium text-ink-gray-8">
            {{ getSenderName(candidate) }}
          </span>
        </Tooltip>
        <span class="truncate text-ink-gray-5">{{ candidate.subject }}</span>
      </div>
      <Button
        v-if="hidden"
        class="-ms-2 mt-1"
        variant="ghost"
        icon-right="lucide-chevron-down"
        :label="__('Show {0} more', [hidden])"
        @click="showAll = true"
      />
    </div>
    <div v-else :class="ROW" class="text-ink-gray-6">
      {{ getEmptyLine(piece.autoLead) }}
    </div>
    <PieceActions class="mt-5">
      <Button
        variant="solid"
        :label="primaryLabel"
        :disabled="!isChange && candidates.length > 0 && !count"
        :loading="isBusy"
        @click="email.save(picks)"
      />
      <Button
        v-if="isChange"
        variant="ghost"
        :label="__('Keep it as it was')"
        @click="email.keepAsItWas()"
      />
      <Button
        v-else-if="candidates.length"
        variant="ghost"
        :label="__('Skip for now')"
        :disabled="isBusy"
        @click="email.save([])"
      />
      <Button
        v-if="piece.existing"
        variant="ghost"
        :label="__('Connect another inbox')"
        :disabled="isBusy"
        @click="email.openConnect()"
      />
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from '../PieceActions.vue'
import {
  SHORT_LIST,
  getAddLabel,
  getEmptyLine,
  getSenderName,
  pickAll,
} from './emailPiece'
import { Button, Checkbox, Switch, Tooltip } from 'frappe-ui'
import { computed, inject, ref } from 'vue'

const ROW = 'flex min-h-10 items-center gap-3 text-base'
const LANES =
  'grid min-h-10 grid-cols-[1.5rem_14rem_minmax(0,1fr)] items-center gap-3'

const email = inject('emailPiece')
const { piece, picks, isChange, isBusy } = email
const showAll = ref(false)

const candidates = computed(() => piece.candidates)
const count = computed(() => picks.value.length)
const rows = computed(() =>
  showAll.value ? candidates.value : candidates.value.slice(0, SHORT_LIST),
)
const hidden = computed(() => candidates.value.length - rows.value.length)

const primaryLabel = computed(() => {
  if (isChange.value && !count.value) return __('Save')
  if (!candidates.value.length) return __('Continue')
  return getAddLabel(count.value)
})

function tick(candidate) {
  piece.picked[candidate.email] = !piece.picked[candidate.email]
}

function tickAll() {
  piece.picked = pickAll(
    candidates.value,
    count.value !== candidates.value.length,
  )
}
</script>
