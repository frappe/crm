<template>
  <!-- a thin outline sets the piece apart from Flow's lines: 16px corners, 16px in at the sides
       and bottom, so a row's 8px hover fill 8px in is concentric with it. A piece pads its own top
       for its first row (a 40px row, or a line of text), so that row's boxes sit 16px in too.
       Buttons line up by their box, never by their text. The end page (Ready) has no outline. -->
  <div
    :class="!bare && 'mt-4 rounded-7 border border-outline-gray-2 px-4 pb-4'"
  >
    <slot />
  </div>
</template>

<script setup>
defineProps({ bare: { type: Boolean, default: false } })
</script>
