<!-- The floating bar over the last rows while rows are selected: the count,
     Edit, Assign To and Export, More, Delete and a clear button. -->
<template>
  <div
    class="flex h-11 w-max max-w-full items-center rounded-6 bg-surface-base py-2 pe-2 ps-3 text-base shadow-[0_1px_2px_rgb(0_0_0/.06),0_8px_24px_rgb(0_0_0/.12),0_24px_48px_rgb(0_0_0/.1)] ring-1 ring-outline-gray-3"
    role="toolbar"
    :aria-label="__('Bulk actions')"
  >
    <Checkbox
      class="me-2"
      :modelValue="true"
      :aria-label="__('Clear selection')"
      @update:modelValue="emit('clear')"
    />
    <span class="min-w-[4ch] truncate text-ink-gray-9" aria-live="polite">
      {{ __('{0} selected', [count]) }}
    </span>
    <template v-if="hasActions">
      <div :class="[DIVIDER, 'me-1 ms-3']" />
      <div class="flex items-center gap-0.5">
        <Button
          v-for="action in layout.buttons"
          :key="action.key"
          variant="ghost"
          :label="action.label"
          :iconLeft="action.icon"
          @click="action.onClick"
        />
        <Dropdown
          v-if="layout.menu.length"
          v-model:open="menuOpen"
          :options="layout.menu"
          side="top"
          align="start"
        >
          <!-- the Dropdown trigger needs a plain element: Tooltip drops the trigger's props -->
          <div class="flex shrink-0">
            <Tooltip>
              <template v-if="!menuOpen" #content>
                <span
                  class="flex items-center gap-2 [&_[data-slot=key]]:text-ink-gray-4"
                >
                  {{ __('More actions') }}
                  <KeyboardShortcut v-if="singleKeysOn" combo="Period" />
                </span>
              </template>
              <Button
                variant="ghost"
                :label="__('More')"
                iconRight="lucide-chevron-down"
              />
            </Tooltip>
          </div>
        </Dropdown>
        <template v-if="layout.trash">
          <div :class="[DIVIDER, 'mx-1']" />
          <Tooltip :text="layout.trash.label">
            <Button
              variant="ghost"
              theme="red"
              :icon="layout.trash.icon"
              :label="layout.trash.label"
              @click="layout.trash.onClick"
            />
          </Tooltip>
        </template>
      </div>
    </template>
    <div :class="[DIVIDER, 'mx-1']" />
    <div class="flex shrink-0">
      <Tooltip>
        <template #content>
          <span
            class="flex items-center gap-2 [&_[data-slot=key]]:text-ink-gray-4"
          >
            {{ __('Clear selection') }} <KeyboardShortcut combo="Escape" />
          </span>
        </template>
        <Button
          variant="ghost"
          icon="lucide-x"
          :label="__('Clear selection')"
          @click="emit('clear')"
        />
      </Tooltip>
    </div>
  </div>
</template>

<script setup>
import { singleKeysOn } from '@/composables/singleKeys'
import {
  Button,
  Checkbox,
  Dropdown,
  KeyboardShortcut,
  Tooltip,
} from 'frappe-ui'
import { computed } from 'vue'

// a ghost button has 8px of its own padding: a divider keeps 4px to a button
const DIVIDER = 'h-4 shrink-0 border-s border-outline-gray-2'

const props = defineProps({
  count: { type: Number, required: true },
  // layoutBulkActions' {buttons, menu, trash}
  layout: { type: Object, required: true },
})

const emit = defineEmits(['clear'])

const menuOpen = defineModel('menuOpen', { type: Boolean, default: false })

const hasActions = computed(
  () =>
    props.layout.buttons.length ||
    props.layout.menu.length ||
    props.layout.trash,
)
</script>
