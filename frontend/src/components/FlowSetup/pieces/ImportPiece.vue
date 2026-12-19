<template>
  <!-- crm#4310 builds this piece -->
  <PieceStub
    piece="import"
    :done-line="__('Leads imported')"
    :skip-label="__('Skip the import')"
  />
</template>

<script setup>
import PieceStub from './PieceStub.vue'
</script>
