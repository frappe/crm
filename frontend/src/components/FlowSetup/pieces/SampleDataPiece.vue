<template>
  <!-- nothing under the rows: the last one sits 8px above the outline too -->
  <PieceChoices
    class="-mb-2"
    :choices="choices"
    :disabled="state.busy"
    :loading="state.removingSamples ? 'remove' : null"
    @pick="pick"
  />
</template>

<script setup>
import PieceChoices from './PieceChoices.vue'
import { hasSampleData } from '../steps'
import { useStep } from '../useStep'
import { computed } from 'vue'

// answered once per run: "done" keeps or adds sample data, "skipped" goes without it
const step = useStep()
const { setup, state } = step

// guided Setup's sample data (in, or still being made) is kept or removed; otherwise it is offered
const isKeepOrRemove = computed(() => hasSampleData(setup.status.data))

const choices = computed(() =>
  isKeepOrRemove.value
    ? [
        {
          key: 'keep',
          icon: 'lucide-flask-conical',
          label: __('Keep sample data'),
        },
        { key: 'remove', icon: 'lucide-trash-2', label: __('Remove it') },
      ]
    : [
        {
          key: 'add',
          icon: 'lucide-flask-conical',
          label: __('Add sample data'),
        },
        {
          key: 'empty',
          icon: 'lucide-square-dashed',
          label: __('Start with an empty CRM'),
        },
      ],
)

const ANSWERS = {
  // the job runs in the background: the Samples row shows its progress, the next step opens at once
  add: async () =>
    (await setup.addSampleData()) && finish(__('Adding sample data')),
  empty: () => finish(__('Start with an empty CRM'), 'skipped'),
  keep: () => finish(__('Sample data kept')),
  remove: async () =>
    (await setup.removeSampleData()) &&
    finish(__('Sample data removed'), 'skipped'),
}

function pick(choice) {
  if (state.busy) return
  ANSWERS[choice.key]()
}

function finish(line, status = 'done') {
  return step.finish({ line, status })
}
</script>
