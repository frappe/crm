<!-- The Arrange page's "+ Add tab" and "+ Add section" buttons: a menu of the hidden items, each one line with who hid it on its right ("Hidden by you", "Hidden by team" or "Off by default"); picking one shows it again in its place. -->
<template>
  <Dropdown :options="options" :align="align">
    <template #default="{ open }">
      <slot :open="open" :count="items.length">
        <Button
          variant="ghost"
          iconLeft="lucide-plus"
          :disabled="!items.length"
          :tooltip="items.length ? '' : emptyTooltip"
        >
          {{ label }}
          <template v-if="items.length" #suffix>
            <Badge :label="String(items.length)" />
          </template>
        </Button>
      </slot>
    </template>
  </Dropdown>
</template>

<script setup>
import { getHiddenNote } from '@/components/GenericRecord/customize/pageItems'
import { Badge, Button, Dropdown } from 'frappe-ui'
import { computed, h } from 'vue'

const props = defineProps({
  /** The LayoutList whose hidden items the menu lists. */
  list: { type: Object, required: true },
  /** The button's label, such as "Add tab". */
  label: { type: String, default: '' },
  emptyTooltip: { type: String, default: '' },
  align: { type: String, default: 'end' },
})

const items = computed(() =>
  props.list.hiddenItems.filter((item) => props.list.canChange(item.name)),
)

const options = computed(() =>
  items.value.map((item) => ({
    label: item.label,
    icon: item.icon,
    onClick: () => props.list.show(item.name),
    slots: {
      suffix: () =>
        h(
          'span',
          { class: 'ml-auto pl-6 text-sm text-ink-gray-5' },
          getHiddenNote(props.list, item.name),
        ),
    },
  })),
)
</script>
