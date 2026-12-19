<template>
  <!-- crm#4310 builds this piece -->
  <PieceStub
    piece="email"
    :done-line="__('Email connected')"
    :skip-label="__('Skip email')"
  />
</template>

<script setup>
import PieceStub from './PieceStub.vue'
</script>
