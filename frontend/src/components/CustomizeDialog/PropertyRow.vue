<!-- One line of the right panel: a label on its lane, then the control. A `tooltip` on the label says more. -->
<template>
  <div class="flex gap-2" :class="top ? 'items-start' : 'h-10 items-center'">
    <!-- the text, not `disabled`: a disabled Tooltip draws another tree -->
    <Tooltip :text="tooltip">
      <span
        class="w-28 shrink-0 text-base text-ink-gray-6"
        :class="top && 'flex h-10 items-center'"
      >
        {{ label }}
      </span>
    </Tooltip>
    <div class="flex min-w-0 flex-1 items-center">
      <slot />
    </div>
  </div>
</template>

<script setup>
import { Tooltip } from 'frappe-ui'

defineProps({
  label: { type: String, required: true },
  /** Where the property acts, shown on the label's hover. */
  tooltip: { type: String, default: '' },
  /** The control is taller than a line, such as a list: the label sits on its first line. */
  top: { type: Boolean, default: false },
})
</script>
