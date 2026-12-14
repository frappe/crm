<template>
  <Teleport v-if="showHeader" to="#app-header">
    <slot>
      <header
        class="flex h-10.5 items-center justify-between gap-2 py-[7px] sm:pl-5 pl-2"
      >
        <!-- shrinks only once the right side is down to its own controls, so
             script buttons move into ⋯ before the title is shortened -->
        <div class="flex min-w-0 items-center gap-2">
          <slot name="left-header" />
        </div>
        <!-- takes the free space, so CustomActions can fit its buttons in it -->
        <div class="flex flex-1 items-center justify-end gap-2">
          <slot name="right-header" class="flex items-center gap-2" />
        </div>
      </header>
    </slot>
  </Teleport>
</template>
<script setup>
import { ref, nextTick } from 'vue'

const showHeader = ref(false)

nextTick(() => {
  showHeader.value = true
})
</script>
