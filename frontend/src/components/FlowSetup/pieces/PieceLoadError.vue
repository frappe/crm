<template>
  <!-- a piece whose chunk did not come: the site was down, or a deploy replaced it -->
  <div class="pt-2.5">
    <PieceStatus state="failed" :text="__('Couldn\'t load this step.')" />
    <PieceActions class="mt-3.5">
      <Button variant="subtle" :label="__('Try again')" @click="retry()" />
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import PieceStatus from './PieceStatus.vue'
import { Button } from 'frappe-ui'
import { inject } from 'vue'

defineProps({ error: { default: null } })

const retry = inject('retryPiece')
</script>
