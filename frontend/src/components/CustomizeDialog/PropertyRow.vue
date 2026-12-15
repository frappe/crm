<!-- One line of the right panel: a label on its lane, then the control. A `tooltip` on the label says more. In the All properties dialog (PROPERTY_ROWS) the label lane is wider and a lane in the gutter before it holds a blue dot while the property is `changed` and not saved, so labels stay on the headings' edge. -->
<template>
  <div class="flex gap-2" :class="top ? 'items-start' : 'h-10 items-center'">
    <!-- -ml-3.5 takes back the lane and the gap: the dot hangs in the dialog's gutter -->
    <span
      v-if="dialogRows"
      class="-ml-3.5 flex h-10 w-1.5 shrink-0 items-center"
    >
      <Tooltip v-if="changed" :text="__('Changed, not saved')">
        <span
          class="size-1.5 rounded-full bg-surface-blue-7"
          :aria-label="__('Changed, not saved')"
          role="img"
        />
      </Tooltip>
    </span>
    <!-- the text, not `disabled`: a disabled Tooltip draws another tree -->
    <Tooltip :text="tooltip">
      <span
        class="flex shrink-0 items-center gap-1 text-base text-ink-gray-6"
        :class="[dialogRows?.lane ?? 'w-28', top && 'h-10']"
      >
        {{ label }}
        <span v-if="required" class="text-ink-red-4">*</span>
      </span>
    </Tooltip>
    <div class="flex min-w-0 flex-1 items-center">
      <slot />
    </div>
  </div>
</template>

<script setup>
import { Tooltip } from 'frappe-ui'
import { inject } from 'vue'
import { PROPERTY_ROWS } from './keys'

defineProps({
  label: { type: String, required: true },
  /** Where the property acts, shown on the label's hover. */
  tooltip: { type: String, default: '' },
  /** The field cannot be saved without it: a red star after the label. */
  required: { type: Boolean, default: false },
  /** The control is taller than a line, such as a list: the label sits on its first line. */
  top: { type: Boolean, default: false },
  /** Changed since the last Save: a blue dot in the dialog's mark lane. */
  changed: { type: Boolean, default: false },
})
const dialogRows = inject(PROPERTY_ROWS, null)
</script>
