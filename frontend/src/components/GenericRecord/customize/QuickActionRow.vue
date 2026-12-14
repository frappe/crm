<!-- One row of the quick actions' Edit list: the grip (drag it to set the order), the icon (a click opens the icon picker), the name (a double-click edits it in place), who hid it, ⋯ on hover and on a right-click (itemMenus.getActionRowMenu), and the eye that hides or shows it. While the name is edited, the box starts 6px left of the text, so the text does not move. -->
<template>
  <div
    class="group flex h-8 items-center gap-1.5 pr-0.5"
    :class="isMuted ? 'text-ink-gray-5' : 'text-ink-gray-8'"
    :data-action="name"
    @contextmenu.prevent="menuOpen = true"
  >
    <Button
      data-drag-handle
      variant="ghost"
      size="xs"
      icon="lucide-grip-vertical"
      class="cursor-grab"
      :label="__('{0}: drag to move', [label])"
      :disabled="list.isOrderCode"
    />
    <Popover v-model:open="pickerOpen" align="start">
      <template #trigger>
        <span
          class="flex size-4 shrink-0"
          :class="list.canRename(name) && 'cursor-pointer'"
          @click.stop="openPicker"
        >
          <Icon
            :icon="icon || 'lucide-zap'"
            class="size-4"
            aria-hidden="true"
          />
        </span>
      </template>
      <template #default>
        <LucideIconPicker
          :current="typeof icon === 'string' ? icon : ''"
          @pick="pickIcon"
        />
      </template>
    </Popover>
    <span
      v-if="isEdited"
      class="-ml-1 flex h-7 min-w-0 flex-1 items-center rounded-4 border border-outline-gray-4 bg-surface-base pl-[5px] pr-1.5"
    >
      <InlineName
        fill
        :label="label"
        :placeholder="list.getBase(name).label"
        @save="save"
        @cancel="emit('update:editing', false)"
      />
    </span>
    <Tooltip v-else :text="hint" :disabled="!hint" placement="left">
      <span
        class="ml-0.5 min-w-0 flex-1 truncate text-base leading-5"
        @dblclick="startRename"
      >
        {{ label }}
      </span>
    </Tooltip>
    <span
      v-if="isHidden"
      class="shrink-0 whitespace-nowrap text-sm text-ink-gray-5"
    >
      {{ getHiddenNote(list, name) }}
    </span>
    <ItemMenu
      v-if="!isEdited"
      v-model:open="menuOpen"
      :options="options"
      :label="label"
      size="xs"
      :class="
        !menuOpen && 'invisible group-hover:visible group-focus-within:visible'
      "
    />
    <Button
      variant="ghost"
      size="xs"
      :icon="isHidden ? 'lucide-eye-off' : 'lucide-eye'"
      :label="isHidden ? __('Show {0}', [label]) : __('Hide {0}', [label])"
      :tooltip="isHidden ? __('Show') : __('Hide')"
      :disabled="!list.canChange(name)"
      @click="toggle"
    />
  </div>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import LucideIconPicker from '@/components/LucideIconPicker.vue'
import InlineName from '@/components/GenericRecord/customize/InlineName.vue'
import ItemMenu from '@/components/GenericRecord/customize/ItemMenu.vue'
import { getActionRowMenu } from '@/components/GenericRecord/customize/itemMenus'
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { getHiddenNote } from '@/components/GenericRecord/customize/pageItems'
import { Button, Popover, Tooltip } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  /** The quick actions, a LayoutList. */
  list: { type: Object, required: true },
  /** The action's name in the list. */
  name: { type: String, required: true },
  /** 'me' or 'everyone'. */
  scope: { type: String, required: true },
  /** Whether its name is edited in place now; one row at a time. */
  editing: { type: Boolean, default: false },
})

const emit = defineEmits(['update:editing'])

const menuOpen = ref(false)
const pickerOpen = ref(false)

const label = computed(() => props.list.getLabel(props.name))
const icon = computed(() => props.list.getIcon(props.name))
const isHidden = computed(() => props.list.hidden.includes(props.name))
const isMuted = computed(
  () => isHidden.value || props.list.isConditional(props.name),
)
const isEdited = computed(
  () => props.editing && props.list.canRename(props.name),
)

const options = computed(() =>
  getActionRowMenu(props.list, props.name, {
    scope: props.scope,
    onRename: () => afterMenuCloses(() => emit('update:editing', true)),
    onChangeIcon: () => afterMenuCloses(() => (pickerOpen.value = true)),
  }),
)

// "Team name: Comment" on an action renamed for you; when it shows, on one this record does not show
const hint = computed(() => {
  const { list, name, scope } = props
  const notes = []
  if (scope === 'me' && list.isRenamed(name))
    notes.push(__('Team name: {0}', [list.getBase(name).label]))
  if (list.isConditional(name)) notes.push(list.items[name].reason)
  return notes.join(' · ')
})

function startRename() {
  if (props.list.canRename(props.name)) emit('update:editing', true)
}

function openPicker() {
  if (props.list.canRename(props.name)) pickerOpen.value = true
}

function pickIcon(name) {
  props.list.setIcon(props.name, name)
  pickerOpen.value = false
}

function save(text) {
  props.list.rename(props.name, text)
  emit('update:editing', false)
}

function toggle() {
  if (isHidden.value) props.list.show(props.name)
  else props.list.hide(props.name)
}
</script>
