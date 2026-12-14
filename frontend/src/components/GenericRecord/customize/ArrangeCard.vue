<!-- One side panel section in Arrange page mode: an outlined one-line card, its title only. The whole card drags; a muted grip on the left and a muted ⋯ both darken on hover. ⋯ or a right-click opens its menu (itemMenus.js). The Fields card lists its field sections, one line each. A card under the Hidden line, or one this record does not show, is quiet and says so on its right; one the team's script hides in code has a lock and does not drag. -->
<template>
  <div
    data-drag-handle
    :data-no-drag="isLocked || undefined"
    class="customize-card group flex flex-col rounded-4 border pl-[3px] pr-0.5"
    :class="[
      menuOpen
        ? 'border-outline-gray-4'
        : 'border-outline-gray-2 hover:border-outline-gray-3',
      !isQuiet && 'bg-surface-base',
      !isLocked && 'cursor-grab',
    ]"
    :data-section="name"
    @contextmenu.prevent="menuOpen = true"
  >
    <div class="flex h-9 min-w-0 items-center gap-1.5">
      <span
        class="lucide-grip-vertical size-4 shrink-0 text-ink-gray-4 group-hover:text-ink-gray-7"
        :class="isLocked && 'invisible'"
        aria-hidden="true"
      />
      <Tooltip :text="hint" :disabled="!hint" placement="left">
        <span
          class="min-w-0 flex-1 truncate text-base"
          :class="isQuiet ? 'text-ink-gray-5' : 'font-semibold text-ink-gray-8'"
        >
          {{ item.label }}
        </span>
      </Tooltip>
      <span
        v-if="isLocked"
        class="lucide-lock size-4 shrink-0 text-ink-gray-5"
        aria-hidden="true"
      />
      <span
        v-if="note"
        class="shrink-0 whitespace-nowrap text-base text-ink-gray-5"
      >
        {{ note }}
      </span>
      <ItemMenu
        v-model:open="menuOpen"
        :options="options"
        :label="item.label"
      />
    </div>
    <div
      v-for="line in item.lines"
      :key="line.name"
      class="flex h-8 min-w-0 items-center pl-[22px] pr-2 text-base text-ink-gray-5"
    >
      <span class="truncate">{{ getLineText(line) }}</span>
    </div>
  </div>
</template>

<script setup>
import ItemMenu from '@/components/GenericRecord/customize/ItemMenu.vue'
import {
  getCardMenu,
  getHiddenCardMenu,
} from '@/components/GenericRecord/customize/itemMenus'
import { getHiddenNote } from '@/components/GenericRecord/customize/pageItems'
import { Tooltip } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  /** The side panel sections, a LayoutList. */
  list: { type: Object, required: true },
  /** The section's name in the list. */
  name: { type: String, required: true },
  /** 'me' or 'everyone'. */
  scope: { type: String, required: true },
  /** Opens the side panel's fields editor, from the Fields card's menu. */
  editFields: { type: Function, default: null },
})

const menuOpen = ref(false)

const item = computed(() => props.list.items[props.name])
const isHidden = computed(() => props.list.hidden.includes(props.name))
const isConditional = computed(() => props.list.isConditional(props.name))
const isQuiet = computed(() => isHidden.value || isConditional.value)
// hidden by the team's script in code: it stays under the line
const isLocked = computed(
  () => isHidden.value && !props.list.canChange(props.name),
)

const note = computed(() => {
  if (isHidden.value) return getHiddenNote(props.list, props.name)
  return isConditional.value ? __('Not on this record') : ''
})

// when it shows, on a section this record does not show
const hint = computed(() =>
  isConditional.value && !isHidden.value ? item.value.reason : '',
)

const options = computed(() =>
  isHidden.value
    ? getHiddenCardMenu(props.list, props.name, { scope: props.scope })
    : getCardMenu(props.list, props.name, {
        scope: props.scope,
        onEditFields: props.editFields,
      }),
)

// "Details · 6 fields"
function getLineText(line) {
  const count =
    line.count === 1 ? __('1 field') : __('{0} fields', [line.count])
  return `${line.label} · ${count}`
}
</script>
