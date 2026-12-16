<!-- An Arrange page item's ⋯ (or ⋮ on a tab chip): muted until the item, a `group`, is hovered, or the button is focused or open. The parent opens the same menu on a right-click with v-model:open. -->
<template>
  <Dropdown v-model:open="open" :options="options" :align="align">
    <Button
      variant="ghost"
      :size="size"
      :icon="icon"
      v-bind="$attrs"
      data-no-drag
      :label="__('{0} options', [label])"
      :class="
        !open &&
        '!text-ink-gray-5 focus-visible:!text-ink-gray-8 group-hover:!text-ink-gray-8'
      "
      @click.stop
    />
  </Dropdown>
</template>

<script setup>
import { Button, Dropdown } from 'frappe-ui'

defineOptions({ inheritAttrs: false })

defineProps({
  /** The menu, as itemMenus.js builds it. */
  options: { type: Array, required: true },
  /** The item's name, for the button's label. */
  label: { type: String, required: true },
  align: { type: String, default: 'end' },
  icon: { type: String, default: 'lucide-ellipsis' },
  size: { type: String, default: 'sm' },
})

const open = defineModel('open', { type: Boolean, default: false })
</script>
