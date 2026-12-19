<template>
  <!-- crm#4309 builds this piece -->
  <PieceStub
    piece="website"
    :done-line="__('Brand and company details saved')"
    :skip-label="__('I don\'t have a website')"
  />
</template>

<script setup>
import PieceStub from './PieceStub.vue'
</script>
