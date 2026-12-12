<template>
  <!-- frappe-ui's Tooltip drops the attributes a Dropdown or Popover trigger
       hands down (its click, aria-haspopup), so Slot puts them on the button -->
  <Tooltip v-if="!disabled" :side="side">
    <!-- frappe-ui's bubble draws the surface -->
    <template #content>
      <span class="flex items-center gap-1">
        <span>{{ label }}</span>
        <!-- Primary combos (one or many) -->
        <template
          v-for="(_combo, idx) in primaryCombosDisplay"
          :key="'prim-' + idx + _combo"
        >
          <KeyboardShortcut
            class="ms-1 !text-xs !text-ink-gray-4"
            :combo="_combo"
          />
        </template>
        <!-- Alternate combos / equivalents -->
        <template
          v-for="(alt, idx) in altCombosDisplay"
          :key="'alt-' + idx + alt"
        >
          <KeyboardShortcut
            class="ms-1 !text-xs !text-ink-gray-4"
            :combo="alt"
          />
        </template>
      </span>
    </template>
    <Slot v-bind="$attrs"><slot /></Slot>
  </Tooltip>
  <Slot v-else v-bind="$attrs"><slot /></Slot>
</template>

<script setup lang="ts">
import { isPhone } from '@/composables/phoneLayout'
import { singleKeysOn } from '@/composables/singleKeys'
import { isSingleKeyCombo } from '@/utils/shortcuts'
import { Tooltip, KeyboardShortcut } from 'frappe-ui'
import { Slot } from 'reka-ui'
import { computed } from 'vue'

interface Props {
  label: string
  combo?: string | string[]
  altCombos?: string[]
  disabled?: boolean
  side?: 'top' | 'right' | 'bottom' | 'left'
}

const props = withDefaults(defineProps<Props>(), {
  combo: '',
  altCombos: () => [],
  disabled: false,
  side: 'top',
})

const isMac = computed(() => {
  if (typeof navigator === 'undefined') return false
  const platform =
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (navigator as any).userAgentData?.platform || navigator.platform || ''
  if (/Mac|iPod|iPhone|iPad/i.test(platform)) return true
  return /Mac OS X|Macintosh|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
})

function normalizeCombo(raw: string): string {
  if (!raw) return ''
  if (/^mod\+/i.test(raw)) {
    const rest = raw.split('+').slice(1).join('+')
    return (isMac.value ? 'Cmd' : 'Ctrl') + '+' + rest
  }
  return raw
}

// with single-key shortcuts off (Preferences), only ⌘ / Ctrl combos show
function isShown(combo: string): boolean {
  return singleKeysOn.value || !isSingleKeyCombo(combo)
}

function normalizeList(list: string | string[]): string[] {
  const arr = Array.isArray(list) ? list : list ? [list] : []
  return arr.filter(isShown).map(normalizeCombo)
}

// Dedupe Backspace/Delete (prefer Backspace) on macOS
function dedupeMacDeleteVariants(primary: string[], alts: string[]) {
  if (!isMac.value) return { primary, alts }
  const all = [...primary, ...alts]
  if (all.includes('Delete') && all.includes('Backspace')) {
    return {
      primary: primary.filter((k) => k !== 'Delete'),
      alts: alts.filter((k) => k !== 'Delete'),
    }
  }
  return { primary, alts }
}

// a phone has no keyboard: the label alone
const normalizedPrimary = computed(() =>
  isPhone.value ? [] : normalizeList(props.combo),
)
const normalizedAlt = computed(() =>
  isPhone.value ? [] : props.altCombos.filter(isShown).map(normalizeCombo),
)

// Apply dedupe once to both arrays to avoid circular dependency
const deduped = computed(() =>
  dedupeMacDeleteVariants(normalizedPrimary.value, normalizedAlt.value),
)

const primaryCombosDisplay = computed(() => deduped.value.primary)
const altCombosDisplay = computed(() => deduped.value.alts)

defineOptions({ name: 'ShortcutTooltip', inheritAttrs: false })
</script>
