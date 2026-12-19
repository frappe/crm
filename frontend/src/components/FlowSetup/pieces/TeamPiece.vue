<template>
  <!-- crm#4311 builds this piece -->
  <PieceStub
    piece="team"
    :done-line="__('Team invited')"
    :skip-label="__('Just me for now')"
  />
</template>

<script setup>
import PieceStub from './PieceStub.vue'
</script>
