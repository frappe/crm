<!-- A row's short pick list on a phone (other types, a theme): a bottom sheet over the search, 48 px rows, the current option checked. -->
<template>
  <BottomSheet v-model:open="open" :title="title">
    <div class="flex flex-col pb-6" role="listbox" :aria-label="title">
      <div
        v-for="item in commands"
        :key="item.id"
        role="option"
        tabindex="0"
        :aria-selected="Boolean(item.checked)"
        :aria-disabled="item.disabled || undefined"
        class="cursor-pointer outline-none focus-visible:bg-surface-gray-2"
        @click="pick(item)"
        @keydown.enter.prevent="pick(item)"
      >
        <CommandPaletteRow
          :command="{ ...item, title: item.shortTitle || item.title }"
          :active="false"
          touch
        />
      </div>
    </div>
  </BottomSheet>
</template>

<script setup>
import { BottomSheet } from 'frappe-ui'
import { useBackClose } from '@/composables/phone'
import CommandPaletteRow from './CommandPaletteRow.vue'

defineProps({
  title: { type: String, default: '' },
  commands: { type: Array, default: () => [] },
})

const emit = defineEmits(['pick'])
const open = defineModel('open', { type: Boolean, default: false })

useBackClose(
  () => open.value,
  () => (open.value = false),
)

function pick(item) {
  if (item.disabled) return
  emit('pick', item)
}
</script>
