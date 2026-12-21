<template>
  <div ref="root" class="flex items-start gap-3 py-1.5">
    <span class="flex h-9 w-24 shrink-0 items-center text-base text-ink-gray-5">
      {{ label }}
    </span>
    <div class="flex min-w-0 max-w-[280px] flex-1 flex-col">
      <ActionContextMenu :groups="menuGroups">
        <TransitionGroup
          tag="div"
          class="flex w-full flex-col"
          role="list"
          :move-class="MOVE"
          :enter-active-class="ENTER"
          enter-from-class="opacity-0"
        >
          <div
            v-for="(chip, index) in rows"
            :key="chip.id"
            role="listitem"
            class="group -mx-2 flex h-9 items-center gap-2 rounded-4 px-2 transition-colors duration-150 motion-reduce:transition-none"
            :class="[
              draggedId === chip.id && 'bg-surface-gray-2',
              canDrag && editingId !== chip.id && 'cursor-grab',
            ]"
            :draggable="canDrag && editingId !== chip.id && !disabled"
            @dragstart="dragStart($event, chip)"
            @dragover.prevent="dragOver($event, index)"
            @drop.prevent="draggedId = null"
            @dragend="draggedId = null"
            @contextmenu="menuIndex = index"
          >
            <IndicatorIcon
              v-if="colors"
              class="shrink-0"
              :class="parseColor(colors.get(chip.id))"
              aria-hidden="true"
            />
            <!-- at rest the name is not a field, so a drag or a right-click lands on the row -->
            <span
              class="flex min-w-0 flex-1"
              :class="editingId !== chip.id && canRename(chip) && 'cursor-text'"
              @click="focusChip(chip)"
            >
              <TextInput
                variant="ghost"
                class="fill-part -ms-[9px] min-w-0 flex-1 rounded-4 border border-transparent focus-within:border-outline-gray-4 focus-within:shadow-sm"
                :class="editingId !== chip.id && 'pointer-events-none'"
                :model-value="chip.label"
                :placeholder="placeholder"
                :data-chip="chip.id"
                :aria-label="getItemLabel(index)"
                :readonly="disabled || !canRename(chip)"
                @update:model-value="rename(chip, $event)"
                @focus="editingId = chip.id"
                @blur="stopEditing(chip)"
                @keydown="onKey($event, chip, index)"
              />
            </span>
            <!-- the lock and the remove button share one lane, so nothing moves on hover -->
            <Tooltip v-if="locks[chip.name]" :text="locks[chip.name].reason">
              <span
                class="-me-1.5 flex size-7 shrink-0 items-center justify-center rounded text-ink-gray-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
                tabindex="0"
                :aria-label="locks[chip.name].reason"
              >
                <span class="lucide-lock size-4" aria-hidden="true" />
              </span>
            </Tooltip>
            <Button
              v-else
              variant="ghost"
              icon="lucide-x"
              class="-me-1.5"
              :class="REVEAL"
              :aria-label="__('Remove {0}', [chip.label])"
              :disabled="disabled"
              @click="remove(chip)"
            />
          </div>
        </TransitionGroup>
      </ActionContextMenu>
      <div class="pt-1">
        <Button
          variant="subtle"
          icon-left="lucide-plus"
          :label="addLabel"
          :disabled="disabled || rows.length >= max"
          @click="add"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { getMovedChips, newChip } from './choiceList'
import { parseColor } from '@/utils'
import { Button, TextInput, Tooltip } from 'frappe-ui'
import { computed, nextTick, ref } from 'vue'

/*
 * A one-line list of choiceList chips: rename in place, add, remove, and with
 * `canDrag` reorder by drag, Alt+arrow keys or the right-click menu. A row whose
 * saved name is in `locks` ({ name: { reason, fixed } }) cannot be removed; a
 * `fixed` one cannot be renamed either. Every change emits the new list.
 */
const props = defineProps({
  label: { type: String, required: true },
  rows: { type: Array, required: true },
  // chip id → colour; leave out for a list with no colour dot
  colors: { type: Map, default: null },
  canDrag: { type: Boolean, default: false },
  locks: { type: Object, default: () => ({}) },
  addLabel: { type: String, required: true },
  placeholder: { type: String, default: '' },
  // the field's label for row `n` (1-based), such as "Deal stage 2"
  itemLabel: { type: Function, required: true },
  max: { type: Number, default: 50 },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['change'])

const MOVE =
  'transition-transform duration-200 ease-in-out motion-reduce:transition-none'
const ENTER =
  'transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none'
// the remove button shows on the row's hover or focus, always on a touch screen
const REVEAL =
  'opacity-0 transition-opacity duration-150 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 motion-reduce:transition-none'

const draggedId = ref(null)
const editingId = ref(null)
const menuIndex = ref(0)
const root = ref(null)

const menuGroups = computed(() => {
  const index = menuIndex.value
  const chip = props.rows[index]
  if (!chip || props.disabled) return []
  const last = props.rows.length - 1
  const moves = [
    {
      label: __('Move up'),
      icon: 'lucide-arrow-up',
      shortcut: 'Alt+ArrowUp',
      disabled: index === 0,
      onClick: () => shift(index, index - 1),
    },
    {
      label: __('Move down'),
      icon: 'lucide-arrow-down',
      shortcut: 'Alt+ArrowDown',
      disabled: index === last,
      onClick: () => shift(index, index + 1),
    },
  ]
  return [
    {
      items: [
        {
          label: __('Rename'),
          icon: 'lucide-pencil',
          disabled: !canRename(chip),
          onClick: () => setTimeout(() => focusChip(chip)),
        },
        ...(props.canDrag ? moves : []),
      ],
    },
    {
      items: [
        {
          label: __('Remove'),
          icon: 'lucide-trash-2',
          theme: 'red',
          disabled: Boolean(props.locks[chip.name]),
          onClick: () => remove(chip),
        },
      ],
    },
  ]
})

function getItemLabel(index) {
  return props.itemLabel(index + 1)
}

function canRename(chip) {
  return !props.locks[chip.name]?.fixed
}

function rename(chip, label) {
  emit(
    'change',
    props.rows.map((entry) =>
      entry.id === chip.id ? { ...entry, label } : entry,
    ),
  )
}

function remove(chip) {
  if (props.locks[chip.name]) return
  emit(
    'change',
    props.rows.filter((entry) => entry.id !== chip.id),
  )
}

function stopEditing(chip) {
  editingId.value = null
  const current = props.rows.find((entry) => entry.id === chip.id)
  if (current && !current.label.trim() && props.rows.length > 1) remove(current)
}

function focusChip(chip) {
  if (props.disabled || !canRename(chip)) return
  const field = root.value?.querySelector(`[data-chip="${chip.id}"]`)
  ;(field?.matches('input') ? field : field?.querySelector('input'))?.focus()
}

async function add() {
  const chip = newChip()
  emit('change', [...props.rows, chip])
  await nextTick()
  focusChip(chip)
}

/* Moving a row in the DOM blurs its field, so a keyboard move focuses it again. */
async function shift(from, to, refocus = false) {
  const list = props.canDrag && getMovedChips(props.rows, from, to)
  if (!list) return
  const chip = props.rows[from]
  emit('change', list)
  if (!refocus) return
  await nextTick()
  focusChip(chip)
}

function onKey(event, chip, index) {
  if (event.key === 'Enter') event.target.blur()
  else if (
    event.key === 'Backspace' &&
    !chip.label &&
    props.rows.length > 1 &&
    !props.locks[chip.name]
  )
    remove(chip)
  else if (event.altKey && event.key === 'ArrowUp') {
    event.preventDefault()
    shift(index, index - 1, true)
  } else if (event.altKey && event.key === 'ArrowDown') {
    event.preventDefault()
    shift(index, index + 1, true)
  }
}

// the row itself moves as it is dragged, so the browser's drag image is hidden
let blank = null
function dragStart(event, chip) {
  draggedId.value = chip.id
  blank ??= Object.assign(new Image(), {
    src: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
  })
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', chip.label)
  event.dataTransfer.setDragImage(blank, 0, 0)
}

/* The dragged row takes a row's place once the pointer passes that row's middle. */
function dragOver(event, index) {
  if (draggedId.value == null) return
  const from = props.rows.findIndex((chip) => chip.id === draggedId.value)
  if (from === index) return
  const box = event.currentTarget.getBoundingClientRect()
  const middle = box.top + box.height / 2
  if (
    (from < index && event.clientY > middle) ||
    (from > index && event.clientY < middle)
  )
    shift(from, index)
}
</script>
