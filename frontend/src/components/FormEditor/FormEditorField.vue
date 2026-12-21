<template>
  <!-- the hover and selection fill is a layer 6px outside the field, so nothing moves -->
  <div
    class="group relative rounded-4 focus-visible:outline-offset-[6px]"
    :class="phone ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'"
    tabindex="0"
    role="button"
    :aria-pressed="selected"
    :aria-label="row.label || __('Untitled field')"
    :data-key="row.key"
    @click.stop="emit('select')"
    @dblclick.stop="!phone && emit('rename')"
    @contextmenu="emit('context', $event)"
    @keydown="onKeydown"
  >
    <span
      aria-hidden="true"
      class="pointer-events-none absolute -inset-1.5 rounded-[14px] transition-colors duration-100 motion-reduce:transition-none"
      :class="
        renaming
          ? ''
          : selected
            ? 'bg-surface-gray-1 ring-1 ring-inset ring-outline-gray-4 dark:bg-surface-elevation-2'
            : 'group-hover:bg-surface-gray-1 dark:group-hover:bg-surface-elevation-2'
      "
    />
    <div class="relative">
      <span
        v-if="kind === 'check'"
        class="flex items-center gap-2"
        :class="phone ? 'h-10' : 'h-9'"
      >
        <span
          aria-hidden="true"
          class="size-4 shrink-0 rounded-1 bg-surface-gray-2"
        />
        <span class="truncate text-base text-ink-gray-7">
          {{ label
          }}<span v-if="isRequired" class="ms-0.5 text-ink-red-4">*</span>
        </span>
      </span>
      <template v-else>
        <span
          v-if="renaming"
          class="-mx-1.5 -my-1 block rounded-4 bg-surface-base px-1.5 py-1 text-base leading-5 text-ink-gray-8 ring-1 ring-outline-gray-4"
        >
          <FormEditorInlineName
            :label="row.label"
            :fallback="row.label"
            :aria-label="__('Field label')"
            @save="(text) => emit('renamed', text)"
            @cancel="emit('renamed', null)"
          />
        </span>
        <span v-else class="block truncate text-base leading-5 text-ink-gray-7">
          {{ label
          }}<span v-if="isRequired" class="ms-0.5 text-ink-red-4">*</span>
        </span>
        <span
          aria-hidden="true"
          class="mt-1.5 flex rounded-4 bg-surface-gray-2 px-3 text-base text-ink-gray-4"
          :class="
            kind === 'long'
              ? 'h-[68px] pt-2'
              : [phone ? 'h-10' : 'h-9', 'items-center']
          "
        >
          <span class="min-w-0 flex-1 truncate">{{ hint }}</span>
          <span
            v-if="kind === 'select'"
            class="lucide-chevron-down size-4 shrink-0 text-ink-gray-5"
          />
        </span>
      </template>
      <span
        v-if="row.description"
        class="mt-1.5 block text-base text-ink-gray-5"
      >
        {{ row.description }}
      </span>
    </div>
  </div>
</template>

<script setup>
import FormEditorInlineName from './FormEditorInlineName.vue'
import {
  getFieldKind,
  getFieldtype,
  getTypeLabel,
  isAlwaysRequired,
} from './formModel'
import { computed } from 'vue'

/*
 * One field in the editor's card, drawn as visitors see it: label, the input's
 * shape with the type (or the saved placeholder) as its hint, and help text.
 * Keys: Enter or Space selects, F2 renames, Alt+arrows move, Delete removes.
 * A double-click renames, a right-click asks the host for the field's menu.
 */
const props = defineProps({
  row: { type: Object, required: true },
  selected: { type: Boolean, default: false },
  // the label is an input (a double-click renames it)
  renaming: { type: Boolean, default: false },
  // inputs 40px tall, tapped not dragged
  phone: { type: Boolean, default: false },
})
// renamed: the new label, or null when Esc cancelled
const emit = defineEmits([
  'select',
  'move',
  'remove',
  'rename',
  'renamed',
  'context',
])

const kind = computed(() => getFieldKind(getFieldtype(props.row).fieldtype))
const label = computed(() => props.row.label.trim() || __('Untitled field'))
const isRequired = computed(() => props.row.reqd || isAlwaysRequired(props.row))
const hint = computed(
  () => props.row.saved?.placeholder || getTypeLabel(props.row),
)

const MOVES = {
  ArrowUp: { by: -1 },
  ArrowDown: { by: 1 },
  ArrowLeft: { column: -1 },
  ArrowRight: { column: 1 },
}

function onKeydown(event) {
  if (event.target !== event.currentTarget) return
  if (event.altKey && MOVES[event.key]) {
    event.preventDefault()
    return emit('move', MOVES[event.key])
  }
  if (event.key === 'F2' && !props.phone) {
    event.preventDefault()
    return emit('rename')
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    return emit('select')
  }
  if (['Delete', 'Backspace'].includes(event.key)) {
    event.preventDefault()
    emit('remove')
  }
}
</script>
