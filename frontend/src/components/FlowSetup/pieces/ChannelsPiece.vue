<template>
  <!-- crm#4309 builds this piece; the shell's branching runs on what it picks -->
  <div class="flex flex-col gap-1 pt-3">
    <Checkbox
      v-for="branch in BRANCHES"
      :key="branch.key"
      v-model="picked[branch.key]"
      class="h-8"
      :label="branch.label()"
    />
    <div class="flex flex-wrap items-center gap-2 pt-3">
      <Button
        variant="solid"
        :label="__('Continue')"
        :loading="setup.state.busy"
        @click="save"
      />
      <Button
        v-if="setup.state.open?.change"
        variant="ghost"
        :label="__('Keep it as it was')"
        @click="setup.cancelChange()"
      />
    </div>
  </div>
</template>

<script setup>
import { BRANCHES } from '../steps'
import { Button, Checkbox } from 'frappe-ui'
import { inject, reactive, watch } from 'vue'

const setup = inject('flowSetup')
const { state, setupPreview } = setup
const list = new Intl.ListFormat(undefined, { type: 'conjunction' })

const picked = reactive(
  Object.fromEntries(
    BRANCHES.map((branch) => [
      branch.key,
      setupPreview.channels.includes(branch.key) ||
        state.steps[branch.key] === 'done',
    ]),
  ),
)
watch(
  picked,
  () => {
    setupPreview.channels = BRANCHES.map((branch) => branch.key).filter(
      (key) => picked[key],
    )
  },
  { immediate: true },
)

/* Branches not picked are skipped unless already set up; picked ones open next. */
function save() {
  const queue = setupPreview.channels
  const steps = Object.fromEntries(
    BRANCHES.filter(
      (branch) => !picked[branch.key] && !state.steps[branch.key],
    ).map((branch) => [branch.key, 'skipped']),
  )
  const labels = BRANCHES.filter((branch) => picked[branch.key]).map((branch) =>
    branch.label(),
  )
  setup.finishPiece('channels', {
    line: labels.length
      ? __('Leads come from {0}', [list.format(labels)])
      : __('No lead channels for now'),
    steps,
    queue,
  })
}
</script>
