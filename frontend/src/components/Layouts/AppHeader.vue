<!-- The desktop app header: the page's LayoutHeader (teleported into #app-header) and the call UI. A page may host it in one of its columns (useAppHeaderHost); it moves there whole, so a call in progress keeps its state. -->
<template>
  <Teleport :to="appHeaderHost || 'body'" :disabled="!appHeaderHost">
    <div class="flex border-b pr-5">
      <div id="app-header" class="min-w-0 flex-1"></div>
      <div class="flex items-center justify-center">
        <CallUI />
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import CallUI from '@/components/Telephony/CallUI.vue'
import { appHeaderHost } from '@/composables/appHeaderHost'
</script>
