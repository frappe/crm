<template>
  <PieceActions class="pt-4">
    <Button
      variant="solid"
      :label="__('Remove sample data')"
      :loading="removing"
      @click="remove"
    />
    <Button
      variant="ghost"
      :label="__('Keep')"
      :disabled="state.busy"
      @click="keep"
    />
  </PieceActions>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import { useDemoData } from '@/composables/demoData'
import { refreshHome } from '@/composables/homeWidget'
import { Button, call, toast } from 'frappe-ui'
import { inject, ref } from 'vue'

// guided Setup's demo data: removed for good, or kept (step status "done" or "skipped")
const setup = inject('flowSetup')
const { state } = setup
const { isDemoDataCreated } = useDemoData()
const removing = ref(false)

/* Removing takes a few seconds; busy keeps Back to start and Set up myself off meanwhile. */
async function remove() {
  if (state.busy) return
  removing.value = state.busy = true
  try {
    await call('crm.api.settings.discard_demo_data')
  } catch (error) {
    return toast.error(
      error?.messages?.[0] || __('Could not remove sample data'),
    )
  } finally {
    removing.value = state.busy = false
  }
  isDemoDataCreated.value = false
  refreshHome()
  setup.finishPiece('sample_data', { line: __('Sample data removed') })
}

function keep() {
  setup.finishPiece('sample_data', {
    line: __('Sample data kept'),
    status: 'skipped',
  })
}
</script>
