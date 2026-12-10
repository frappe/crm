<!-- The options menu of one item in Arrange page mode, its button muted until the item (a `group`) is hovered or the button is focused or open: move it a place (left and right in a row, up and down in the side panel), keep a section at the top of the side panel, make it start collapsed, open a field section's fields (`editFields`), or hide it. The trigger slot replaces the options button; the parent opens the menu with v-model:open, as on a right-click. -->
<template>
  <Dropdown v-model:open="open" :options="options" :align="align">
    <template #default="{ setOpen }">
      <slot :open="open" :setOpen="setOpen">
        <Button
          variant="ghost"
          :size="size"
          :icon="icon"
          data-no-drag
          :label="__('{0} options', [item.label])"
          :class="
            !open &&
            '!text-ink-gray-5 focus-visible:!text-ink-gray-8 group-hover:!text-ink-gray-8'
          "
          @click.stop
        />
      </slot>
    </template>
  </Dropdown>
</template>

<script setup>
import { Button, Dropdown } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** The LayoutList the item is in. */
  list: { type: Object, required: true },
  /** The item: `{ name, label }` and the list's own fields. */
  item: { type: Object, required: true },
  /** 'row' moves left and right, 'column' up and down. */
  direction: { type: String, default: 'row' },
  align: { type: String, default: 'end' },
  /** Opens the item's fields editor; a field section's menu has "Edit fields…" when given. */
  editFields: { type: Function, default: null },
  icon: { type: String, default: 'lucide-ellipsis' },
  size: { type: String, default: 'sm' },
})

const open = defineModel('open', { type: Boolean, default: false })

const options = computed(() => {
  const { list, item } = props
  const isRow = props.direction === 'row'
  const canChange = list.canChange(item.name)
  return [
    {
      group: 'move',
      hideLabel: true,
      options: [
        {
          label: isRow ? __('Move left') : __('Move up'),
          icon: isRow ? 'lucide-arrow-left' : 'lucide-arrow-up',
          disabled: !list.canMove(item.name, -1),
          onClick: () => list.moveBy(item.name, -1),
        },
        {
          label: isRow ? __('Move right') : __('Move down'),
          icon: isRow ? 'lucide-arrow-right' : 'lucide-arrow-down',
          disabled: !list.canMove(item.name, 1),
          onClick: () => list.moveBy(item.name, 1),
        },
      ],
    },
    {
      group: 'show',
      hideLabel: true,
      options: [
        item.name in list.sticky && {
          label: __('Keep at top'),
          icon: 'lucide-arrow-up-to-line',
          switch: true,
          switchValue: list.sticky[item.name],
          disabled: !canChange,
          onClick: (value) => list.setSticky(item.name, value),
        },
        item.name in list.collapsed && {
          label: __('Starts collapsed'),
          icon: 'lucide-fold-vertical',
          switch: true,
          switchValue: list.collapsed[item.name],
          disabled: !canChange,
          onClick: (value) => list.setCollapsed(item.name, value),
        },
        props.editFields && {
          label: __('Edit fields…'),
          icon: 'lucide-list',
          onClick: () => props.editFields(item.name),
        },
        {
          label: __('Hide'),
          icon: 'lucide-eye-off',
          disabled: !canChange,
          onClick: () => list.hide(item.name),
        },
      ].filter(Boolean),
    },
  ]
})
</script>
