<!-- The DocType page's finder: a ghost search icon in the header (Ctrl+J) that opens one search for the doctype's fields, its tables' row fields and the Settings rows (frappe-ui Combobox, button mode: the icon holds no value to type into). Each row is its label and, at the right, the field's type, its table or the setting's group. A setting matches by its label or by desk's name for it. Picking one emits it; the page opens it. -->
<template>
  <Combobox
    v-model:query="query"
    v-model:open="open"
    trigger="button"
    size="md"
    align="end"
    :options="options"
    :filterable="false"
    :placeholder="__('Find a field or setting')"
    :emptyText="__('Nothing matches “{0}”', [query.trim()])"
    :offset="6"
  >
    <template #trigger>
      <ShortcutTooltip :label="__('Find a field or setting')" combo="Mod+J">
        <Button
          variant="ghost"
          icon="lucide-search"
          :aria-label="__('Find a field or setting')"
        />
      </ShortcutTooltip>
    </template>
    <template #search-prefix>
      <span
        class="lucide-search size-4 shrink-0 text-ink-gray-5"
        aria-hidden="true"
      />
    </template>
    <template #item-label="{ item }">
      <span class="block w-60 truncate">{{ item.label }}</span>
    </template>
  </Combobox>
</template>

<script setup>
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { Button, Combobox } from 'frappe-ui'
import { computed, h, ref, watch } from 'vue'
import { findItems } from './finderItems'

const props = defineProps({
  /** What it searches, as findItems takes it: `{ doctypes, kind }`. */
  sources: { type: Object, required: true },
  /** Whether Ctrl+J opens it. */
  enabled: { type: Boolean, default: true },
})
const emit = defineEmits(['pickField', 'pickSetting'])

const query = ref('')
const open = ref(false)
watch(open, (isOpen) => isOpen && (query.value = ''))

const options = computed(() => {
  const { fields, settings } = findItems(query.value, props.sources)
  const option = (item, pick) => ({
    type: 'custom',
    key: item.key,
    label: item.label,
    onClick: () => emit(pick, item),
    slots: { suffix: () => quiet(item.suffix) },
  })
  return [
    fields.length && {
      group: __('Fields'),
      options: fields.map((item) => option(item, 'pickField')),
    },
    settings.length && {
      group: __('Settings'),
      options: settings.map((item) => option(item, 'pickSetting')),
    },
  ].filter(Boolean)
})

// a fixed lane, so the list keeps its width while the search narrows it
const quiet = (text) =>
  h(
    'span',
    { class: 'w-28 shrink-0 truncate text-right text-base text-ink-gray-5' },
    text,
  )

useShortcut({
  match: (event) =>
    (event.metaKey || event.ctrlKey) &&
    !event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === 'j',
  enabled: () => props.enabled,
  whileTyping: true,
  action: () => (open.value = !open.value),
})
</script>
