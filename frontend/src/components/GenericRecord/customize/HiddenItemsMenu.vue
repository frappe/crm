<!-- The Customize page's "+ Add tab" or "+ Add section" button and its menu: the hidden items, each with Show, and the items that show only sometimes, each with when. -->
<template>
  <Popover v-model:open="isOpen" align="start">
    <template #trigger>
      <Button
        variant="ghost"
        iconLeft="lucide-plus"
        :disabled="!hasItems"
        :tooltip="hasItems ? '' : emptyTooltip"
      >
        {{ label }}
        <span v-if="hiddenCount" class="text-ink-gray-5">
          · {{ __('{0} hidden', [hiddenCount]) }}
        </span>
      </Button>
    </template>
    <template #default>
      <div class="flex w-80 flex-col p-1.5">
        <template v-for="(group, index) in shownGroups" :key="group.title">
          <div v-if="index" class="mx-1 my-1.5 h-px bg-outline-gray-1" />
          <div class="px-2.5 pb-1 pt-1.5 text-sm text-ink-gray-5">
            {{ group.title }}
          </div>
          <div
            v-for="item in group.items"
            :key="item.name"
            class="flex min-h-9 items-center gap-3 rounded-md px-2.5 py-1.5 hover:bg-surface-gray-2"
          >
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="truncate text-base text-ink-gray-8">
                {{ item.label }}
              </span>
              <span v-if="item.note" class="text-sm text-ink-gray-5">
                {{ item.note }}
              </span>
            </div>
            <Button
              v-if="item.actionLabel"
              variant="ghost"
              size="sm"
              :label="item.actionLabel"
              @click="run(item)"
            />
          </div>
        </template>
      </div>
    </template>
  </Popover>
</template>

<script setup>
import { Button, Popover } from 'frappe-ui'
import { computed, nextTick, ref } from 'vue'

const props = defineProps({
  /** The button's label, such as "Add tab". */
  label: { type: String, required: true },
  /** `[{ title, items: [{ name, label, note, actionLabel, onAction }] }]`; empty groups are left out. */
  groups: { type: Array, required: true },
  /** How many items are hidden, for the button. */
  hiddenCount: { type: Number, default: 0 },
  emptyTooltip: { type: String, default: '' },
})

const isOpen = ref(false)
const shownGroups = computed(() =>
  props.groups.filter((group) => group.items.length),
)
const hasItems = computed(() => shownGroups.value.length > 0)

// the menu stays open while items remain, so several show in a row
async function run(item) {
  item.onAction()
  await nextTick()
  if (!hasItems.value) isOpen.value = false
}
</script>
