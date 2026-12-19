<template>
  <!-- crm#4311 builds this piece -->
  <PieceStub
    piece="owners"
    :done-line="__('Lead owners set')"
    :skip-label="__('Skip for now')"
  />
</template>

<script setup>
import PieceStub from './PieceStub.vue'
</script>
