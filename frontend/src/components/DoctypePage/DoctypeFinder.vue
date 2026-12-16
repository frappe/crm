<!-- The DocType page's finder: a ghost search icon in the header that opens the field finder (FieldFinder, also Ctrl+J and "#find-field") on the doctype's fields, its tables' row fields and the Settings rows. At the right of each row is the field's type, its table or the setting's group. A setting matches by its label or by desk's name for it. Picking one emits it; the page opens it. -->
<template>
  <ShortcutTooltip
    :label="label"
    :combo="getShortcutCombo(SHORTCUTS.findField)"
  >
    <Button
      variant="ghost"
      icon="lucide-search"
      :aria-label="label"
      @click="openFieldFinder"
    />
  </ShortcutTooltip>
  <FieldFinder
    :label="label"
    :getGroups="getGroups"
    :enabled="enabled"
    @pick="(item, group) => emit(PICKS[group], item)"
  />
</template>

<script setup>
import FieldFinder from '@/components/FieldFinder.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { openFieldFinder } from '@/composables/fieldFinder'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { findItems } from './finderItems'

const props = defineProps({
  /** What it searches, as findItems takes it: `{ doctypes, kind }`. */
  sources: { type: Object, required: true },
  /** Whether the page has it now: Ctrl+J and "#find-field" open it only then. */
  enabled: { type: Boolean, default: true },
})
const emit = defineEmits(['pickField', 'pickSetting'])

const label = __('Find a field or setting')
const PICKS = { fields: 'pickField', settings: 'pickSetting' }

function getGroups(query) {
  const { fields, settings } = findItems(query, props.sources)
  return [
    { name: 'fields', label: __('Fields'), items: fields },
    { name: 'settings', label: __('Settings'), items: settings },
  ]
}
</script>
