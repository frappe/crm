<!-- A lucide icon picker's panel, for a Popover: a search line and a grid of icons. With no search it offers common icons; a search looks through every icon of the lucide sprite (frappe-ui's spritePlugin), the first 64 that match. Emits `pick` with the icon's name, such as "lucide-mail". -->
<template>
  <div class="flex w-[19rem] flex-col gap-2 p-2">
    <TextInput
      v-model="query"
      size="md"
      :placeholder="__('Search icons')"
      :aria-label="__('Search icons')"
      @keydown.enter.prevent="shown[0] && pick(shown[0])"
    >
      <template #prefix>
        <span class="lucide-search size-4 text-ink-gray-5" aria-hidden="true" />
      </template>
    </TextInput>
    <div class="grid grid-cols-8 gap-1">
      <Button
        v-for="icon in shown"
        :key="icon"
        :variant="current === icon ? 'subtle' : 'ghost'"
        :icon="spriteIcon(icon)"
        :label="toLabel(icon)"
        :tooltip="toLabel(icon)"
        @click="pick(icon)"
      />
    </div>
    <p
      v-if="!shown.length"
      class="flex h-8 items-center px-1 text-base text-ink-gray-5"
    >
      {{ __('No icon matches “{0}”', [query]) }}
    </p>
  </div>
</template>

<script setup>
import { spriteIcon } from '@/utils/spriteIcon'
import { Button, TextInput } from 'frappe-ui'
import { computed, onMounted, ref } from 'vue'

defineProps({
  /** The icon picked now, as "lucide-mail". */
  current: { type: String, default: '' },
})

const emit = defineEmits(['pick'])

const COMMON = [
  'activity',
  'history',
  'clock',
  'list',
  'mail',
  'message-square',
  'message-circle',
  'phone',
  'square-check',
  'sticky-note',
  'paperclip',
  'link',
  'file-text',
  'printer',
  'calendar',
  'users',
  'user',
  'building-2',
  'briefcase',
  'handshake',
  'target',
  'flag',
  'star',
  'heart',
  'zap',
  'bell',
  'bookmark',
  'tag',
  'folder',
  'inbox',
  'send',
  'share-2',
  'chart-bar',
  'chart-line',
  'wallet',
  'receipt',
  'truck',
  'package',
  'map-pin',
  'globe',
].map((name) => `lucide-${name}`)
const LIMIT = 64

const query = ref('')
const names = ref([])

onMounted(() => {
  const symbols =
    document.getElementById('lucide-sprite')?.querySelectorAll('symbol') || []
  names.value = [...symbols].map((symbol) => `lucide-${symbol.id}`)
})

const shown = computed(() => {
  const words = query.value.trim().toLowerCase().replace(/\s+/g, '-')
  if (!words) return COMMON
  return (names.value.length ? names.value : COMMON)
    .filter((name) => name.slice(7).includes(words))
    .slice(0, LIMIT)
})

function pick(icon) {
  emit('pick', icon)
}

function toLabel(icon) {
  return icon.slice(7).replaceAll('-', ' ')
}
</script>
