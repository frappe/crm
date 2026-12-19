<template>
  <div class="flex flex-wrap items-center gap-2 pt-4">
    <Button
      variant="solid"
      :label="__('Continue')"
      :loading="setup.state.busy"
      @click="setup.finishPiece(piece, { line: doneLine })"
    />
    <Button
      v-if="setup.state.open?.change"
      variant="ghost"
      :label="__('Keep it as it was')"
      @click="setup.cancelChange()"
    />
    <Button
      v-else-if="skipLabel"
      variant="ghost"
      :label="skipLabel"
      @click="setup.skipPiece(piece, skipLabel)"
    />
  </div>
</template>

<script setup>
import { Button } from 'frappe-ui'
import { inject } from 'vue'

// Stands in for a piece until its ticket builds it (crm#4309–#4312).
defineProps({
  piece: { type: String, required: true },
  doneLine: { type: String, required: true },
  skipLabel: { type: String, default: '' },
})

const setup = inject('flowSetup')
</script>
