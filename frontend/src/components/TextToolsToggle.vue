<!-- Shows or hides a compact writer's formatting buttons, as Gameplan's comment box does. -->
<template>
  <Button
    variant="ghost"
    icon="lucide-case-sensitive"
    :class="{ '!bg-surface-gray-3': shown }"
    :aria-pressed="shown"
    :label="shown ? __('Hide text tools') : __('Text tools')"
    :tooltip="shown ? __('Hide text tools') : __('Text tools')"
    @click="shown = !shown"
  />
</template>

<script setup>
const shown = defineModel({ type: Boolean, default: false })
</script>
