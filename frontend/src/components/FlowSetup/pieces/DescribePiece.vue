<template>
  <div class="pt-4">
    <h3 class="text-base font-semibold text-ink-gray-9">
      {{ __('How do you sell?') }}
    </h3>
    <PieceActions class="mt-4" :skip="__('Skip')" />
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import { useStep } from '../useStep'

useStep()
</script>
