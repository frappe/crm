<!-- What an InboxPanelList row shows: its icon, its label, and its detail at the end. -->
<template>
  <component
    :is="item.icon"
    v-if="item.icon"
    v-bind="item.iconProps"
    class="shrink-0"
  />
  <!-- width 0 keeps a long label out of the section's min-content width -->
  <span class="w-0 grow truncate text-ink-gray-8">{{ item.label }}</span>
  <span
    class="shrink-0 text-sm"
    :class="item.detailClass || 'text-ink-gray-5'"
  >
    {{ item.detail }}
  </span>
</template>

<script setup>
defineProps({
  /** `{ label, detail, detailClass, icon, iconProps }`. */
  item: { type: Object, required: true },
})
</script>
