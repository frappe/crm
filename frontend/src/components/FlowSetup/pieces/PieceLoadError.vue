<template>
  <!-- a piece whose chunk did not come: the site was down, or a deploy replaced it -->
  <div class="pt-4" role="alert">
    <div class="flex h-7 items-center gap-2 text-base text-ink-gray-7">
      <span
        class="lucide-circle-alert size-4 shrink-0 text-ink-gray-5"
        aria-hidden="true"
      />
      {{ __("Couldn't load this step.") }}
    </div>
    <PieceActions class="mt-5">
      <Button variant="subtle" :label="__('Try again')" @click="retry()" />
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import { Button } from 'frappe-ui'
import { inject } from 'vue'

defineProps({ error: { default: null } })

const retry = inject('retryPiece')
</script>
