<!-- The Arrange page's "+ Add tab" and "+ Add section" buttons, or the quick actions' +: a menu of the hidden items, each one line with "Hidden" or "Off by default" on its right; picking one shows it again in its place. -->
<template>
  <Dropdown :options="options" :align="align">
    <template #default="{ open }">
      <slot :open="open" :count="items.length">
        <Button
          variant="ghost"
          iconLeft="lucide-plus"
          :disabled="!items.length"
          :tooltip="items.length ? '' : emptyTooltip"
          :aria-label="ariaLabel || label"
        >
          {{ label }}
          <template v-if="items.length" #suffix>
            <!-- blue while it holds an item Flow just hid -->
            <Badge
              :label="String(items.length)"
              :theme="isLit ? 'blue' : 'gray'"
            />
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
  /** For a button without a label, such as the quick actions' +. */
  ariaLabel: { type: String, default: '' },
  align: { type: String, default: 'end' },
})

const items = computed(() =>
  props.list.hiddenItems.filter((item) => props.list.canChange(item.name)),
)

const isLit = computed(() =>
  items.value.some((item) => props.list.lit.includes(item.name)),
)

const options = computed(() =>
  items.value.map((item) => ({
    label: item.label,
    icon: item.icon,
    onClick: () => props.list.show(item.name),
    slots: {
      suffix: () =>
        h('span', { class: 'text-sm text-ink-gray-5' }, getHiddenNote(item)),
    },
  })),
)
</script>
