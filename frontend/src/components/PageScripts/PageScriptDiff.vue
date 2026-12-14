<!-- Flow's draft against the script, line by line, in the code editor's box. -->
<template>
  <div
    class="overflow-auto rounded-4 bg-surface-gray-2 py-1.5 font-mono text-[13px] leading-[1.6]"
    :class="{ 'script-diff': !maxLines }"
    :style="
      maxLines ? { maxHeight: `calc(${maxLines} * 1.6 * 13px + 12px)` } : null
    "
    role="region"
    :aria-label="__('Flow\'s draft, as changes to the script')"
  >
    <div
      v-for="(line, index) in lines"
      :key="index"
      class="flex min-w-max"
      :class="{
        'bg-surface-green-2': line.kind === 'added',
        'bg-surface-red-2': line.kind === 'removed',
      }"
    >
      <span class="w-10 shrink-0 pe-2 text-right text-ink-gray-4 select-none">
        {{ line.number ?? '' }}
      </span>
      <span
        class="w-5 shrink-0 select-none"
        :class="{
          'text-ink-green-7': line.kind === 'added',
          'text-ink-red-6': line.kind === 'removed',
        }"
      >
        {{ marks[line.kind] }}
      </span>
      <span
        class="pe-4 whitespace-pre"
        :class="line.kind === 'removed' ? 'text-ink-red-7' : 'text-ink-gray-8'"
        >{{ line.text }}</span
      >
    </div>
  </div>
</template>

<script setup>
defineProps({
  // getLineDiff's lines: { kind: same | added | removed, text, number }
  lines: { type: Array, required: true },
  // a short box that scrolls past this many lines; the editor's box size without it
  maxLines: { type: Number, default: 0 },
})

const marks = { same: '', added: '+', removed: '−' }
</script>

<style scoped>
.script-diff {
  max-height: min(50vh, 480px);
  min-height: min(240px, 25vh);
}
</style>
