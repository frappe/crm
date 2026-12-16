<!-- The tab bar's "Hidden" menu in Arrange page mode, with a count: the hidden tabs, each one line with who hid it on its right ("Hidden by you", "Hidden by team" or "Off by default"); picking one shows it again in its place. A tab the team's script hides in code is off, with a lock. -->
<template>
  <Dropdown :options="options" align="end">
    <Button
      variant="ghost"
      iconLeft="lucide-eye-off"
      :disabled="!items.length"
      :tooltip="items.length ? '' : emptyTooltip"
    >
      {{ __('Hidden') }}
      <template v-if="items.length" #suffix>
        <Badge :label="String(items.length)" />
      </template>
    </Button>
  </Dropdown>
</template>

<script setup>
import { getHiddenNote } from '@/components/GenericRecord/customize/pageItems'
import { spriteIcon } from '@/utils/spriteIcon'
import { Badge, Button, Dropdown } from 'frappe-ui'
import { computed, h } from 'vue'

const props = defineProps({
  /** The LayoutList whose hidden items the menu lists. */
  list: { type: Object, required: true },
  emptyTooltip: { type: String, default: '' },
})

const items = computed(() => props.list.hiddenItems)

const options = computed(() =>
  items.value.map((item) => {
    const isLocked = !props.list.canChange(item.name)
    return {
      label: props.list.getLabel(item.name),
      icon: spriteIcon(props.list.getIcon(item.name)),
      disabled: isLocked,
      onClick: () => props.list.show(item.name),
      slots: { suffix: () => getNote(item.name, isLocked) },
    }
  }),
)

function getNote(name, isLocked) {
  return h(
    'span',
    { class: 'ml-auto flex items-center gap-1 pl-6 text-sm text-ink-gray-5' },
    [
      isLocked &&
        h('span', { class: 'lucide-lock size-3.5', 'aria-hidden': 'true' }),
      getHiddenNote(props.list, name),
    ],
  )
}
</script>
