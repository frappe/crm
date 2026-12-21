<template>
  <!-- the folded step rows above are the summary: this opens the CRM and lists what was put off -->
  <div class="pt-8">
    <h2 class="text-3xl font-semibold text-ink-gray-9">
      {{ __('Your CRM is ready.') }}
    </h2>
    <PieceActions
      class="mt-4"
      :primary="{
        label: __('Open your CRM'),
        loading: state.busy && !state.removingSamples,
        disabled: state.removingSamples,
        onClick: setup.openCrm,
      }"
      no-leave
    />
    <div v-if="left.length || hasSamples" class="mt-5">
      <div class="flex h-8 items-center text-base text-ink-gray-5">
        {{ __('Still to do') }}
      </div>
      <div
        v-for="piece in left"
        :key="piece.key"
        class="flex min-h-10 items-center gap-2 text-base"
      >
        <span
          class="lucide-circle size-4 shrink-0 text-ink-gray-4"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 truncate text-ink-gray-8">
          {{ piece.todo() }}
        </span>
        <Button
          variant="ghost"
          :label="__('Do it')"
          :disabled="state.busy"
          @click="setup.openLeft(piece.key)"
        />
      </div>
      <!-- sample data asked for in this run stays until removed: here, or from the CRM sidebar -->
      <div v-if="hasSamples" class="flex min-h-10 items-center gap-2 text-base">
        <span
          class="lucide-circle size-4 shrink-0 text-ink-gray-4"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 truncate text-ink-gray-8">
          {{ __('Sample data · {0}', [getSampleDataLabel(status)]) }}
        </span>
        <Button
          variant="ghost"
          :label="__('Remove')"
          :loading="state.removingSamples"
          :disabled="state.busy && !state.removingSamples"
          @click="setup.removeSampleData()"
        />
      </div>
    </div>
    <template v-if="next.length">
      <p class="mt-6 text-p-base text-ink-gray-8">
        {{ __('What else do you want to set up?') }}
      </p>
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <Button
          v-for="item in next"
          :key="item.key"
          :icon-left="item.icon"
          :label="item.label()"
          @click="item.open(setup)"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import { NEXT, getPiece, getSampleDataLabel } from '../steps'
import { useStep } from '../useStep'
import { Button } from 'frappe-ui'
import { computed, onMounted } from 'vue'

const { setup, state } = useStep()

const next = computed(() => NEXT.filter((item) => !item.isDone(setup)))
const status = computed(() => setup.status.data ?? {})
const hasSamples = computed(() => status.value.sample_data === 'ready')
// what the user put off; the server drops one once it is done anywhere
const left = computed(() =>
  state.left.map(getPiece).filter((piece) => piece?.todo),
)

onMounted(setup.loadLeadCount)
</script>
