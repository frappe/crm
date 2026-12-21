<!-- The desktop app header: the page's LayoutHeader, teleported into #app-header. A page may host it in one of its columns (useAppHeaderHost). -->
<template>
  <Teleport :to="appHeaderHost || 'body'" :disabled="!appHeaderHost">
    <div class="flex border-b pr-5">
      <div id="app-header" class="min-w-0 flex-1"></div>
    </div>
  </Teleport>
</template>

<script setup>
import { appHeaderHost } from '@/composables/appHeaderHost'
</script>
