<!-- One tab in Arrange page mode: an outlined chip with the tab's icon, name and ⋮. The whole chip drags (a grab cursor says so, unless a script sets the order); a click shows the tab's content under the bar, the selected chip has a darker edge. A double-click on the name, or Rename in the menu, edits it in place; a click on the icon, or Change icon…, opens the icon picker. ⋮ or a right-click opens the menu (itemMenus.getTabMenu). A tab this record does not show is quiet and says when it shows. -->
<template>
  <div
    data-drag-handle
    class="customize-card group flex h-[30px] shrink-0 select-none items-center gap-0.5 rounded-4 border pl-2 pr-0.5 text-base"
    :class="[
      isEdited || selected || menuOpen || pickerOpen
        ? 'border-outline-gray-4 text-ink-gray-9'
        : 'border-outline-gray-2 hover:border-outline-gray-3',
      !isEdited &&
        !selected &&
        (isQuiet ? 'text-ink-gray-5' : 'text-ink-gray-7'),
      !isQuiet && 'bg-surface-base',
      !isEdited && !list.isOrderCode && 'cursor-grab',
    ]"
    :data-tab="name"
    @click="emit('select')"
    @contextmenu.prevent="menuOpen = true"
  >
    <Popover v-model:open="pickerOpen" align="start">
      <template #trigger>
        <span
          data-no-drag
          class="mr-1 flex size-4 shrink-0"
          :class="list.canRename(name) && 'cursor-pointer'"
          @click.stop="openPicker"
        >
          <Icon v-if="icon" :icon="icon" class="size-4" aria-hidden="true" />
        </span>
      </template>
      <template #default>
        <LucideIconPicker
          :current="typeof icon === 'string' ? icon : ''"
          @pick="pickIcon"
        />
      </template>
    </Popover>
    <InlineName
      v-if="isEdited"
      :label="list.getLabel(name)"
      :placeholder="list.getBase(name).label"
      @save="save"
      @cancel="emit('update:editing', false)"
    />
    <Tooltip v-else :text="hint" :disabled="!hint">
      <span class="whitespace-nowrap leading-5" @dblclick="startRename">
        {{ list.getLabel(name) }}
      </span>
    </Tooltip>
    <ItemMenu
      v-model:open="menuOpen"
      :options="options"
      :label="list.getLabel(name)"
      icon="lucide-ellipsis-vertical"
      size="xs"
    />
  </div>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import LucideIconPicker from '@/components/LucideIconPicker.vue'
import InlineName from '@/components/GenericRecord/customize/InlineName.vue'
import ItemMenu from '@/components/GenericRecord/customize/ItemMenu.vue'
import { getTabMenu } from '@/components/GenericRecord/customize/itemMenus'
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { Popover, Tooltip } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  /** The tabs, a LayoutList. */
  list: { type: Object, required: true },
  /** The tab's name in the list. */
  name: { type: String, required: true },
  /** 'me' or 'everyone'. */
  scope: { type: String, required: true },
  selected: { type: Boolean, default: false },
  /** Whether its name is edited in place now; one chip at a time. */
  editing: { type: Boolean, default: false },
  /** Opens the Customize dialog on the Details tab's fields; none for a user who cannot edit them. */
  editFields: { type: Function, default: null },
})

const emit = defineEmits(['select', 'update:editing'])

const menuOpen = ref(false)
const pickerOpen = ref(false)

const isEdited = computed(
  () => props.editing && props.list.canRename(props.name),
)
const isQuiet = computed(() => props.list.isConditional(props.name))
const icon = computed(() => props.list.getIcon(props.name))

const options = computed(() =>
  getTabMenu(props.list, props.name, {
    scope: props.scope,
    onRename: () => afterMenuCloses(() => emit('update:editing', true)),
    onChangeIcon: () => afterMenuCloses(() => (pickerOpen.value = true)),
    onEditFields: props.editFields,
  }),
)

// "Team name: Activity" on a tab renamed for you; when it shows, on one this record does not show
const hint = computed(() => {
  const { list, name, scope } = props
  const notes = []
  if (scope === 'me' && list.isRenamed(name))
    notes.push(__('Team name: {0}', [list.getBase(name).label]))
  if (isQuiet.value) notes.push(list.items[name].reason)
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

function save(label) {
  props.list.rename(props.name, label)
  emit('update:editing', false)
}
</script>
