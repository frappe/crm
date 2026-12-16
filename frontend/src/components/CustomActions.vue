<template>
  <!-- on a computer the buttons that do not fit move into ⋯, last first. The
       row takes its parent's free space (zero width, grows), so neither its
       width nor its parent's follows the buttons in it. It keeps room for ⋯
       whenever ⋯ may show, so ⋯ never lies over the controls after it -->
  <div
    ref="row"
    :class="
      isMobileView
        ? 'contents'
        : [
            'flex w-0 flex-1 items-center gap-[inherit] [&>*]:shrink-0 [&>:first-child]:ml-auto',
            mayShowMenu ? 'min-w-7' : 'min-w-0',
          ]
    "
  >
    <template v-if="!isMobileView">
      <!-- a script action's own key shows in its tooltip -->
      <ShortcutTooltip
        v-for="action in normalActions.slice(0, visible)"
        :key="action.label"
        :label="action.label"
        :combo="action.shortcut && getShortcutCombo(action.shortcut)"
        :disabled="!action.shortcut"
      >
        <Button
          :label="action.label"
          :variant="action.solid ? 'solid' : 'subtle'"
          :disabled="Boolean(action.disabled)"
          @click="action.onClick(close)"
        >
          <template v-if="action.icon" #prefix>
            <Icon :icon="action.icon" class="h-4 w-4" />
          </template>
        </Button>
      </ShortcutTooltip>
    </template>
    <DropdownSheet
      v-if="groupedActions.length"
      v-model:open="menuOpen"
      :options="groupedActions"
      :title="__('Actions')"
    >
      <ShortcutTooltip
        :label="__('More actions')"
        :combo="getShortcutCombo(SHORTCUTS.moreMenu)"
        :disabled="isMobileView"
      >
        <Button icon="lucide-ellipsis" :label="__('More actions')" />
      </ShortcutTooltip>
    </DropdownSheet>
  </div>
  <template v-if="groupedWithLabelActions.length && !isMobileView">
    <div v-for="g in groupedWithLabelActions" :key="g.label">
      <Dropdown v-slot="{ open }" :options="g.action">
        <Button
          :label="g.label"
          :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
        />
      </Dropdown>
    </div>
  </template>
</template>

<script setup>
import { computed, useTemplateRef } from 'vue'
import { Dropdown } from 'frappe-ui'
import DropdownSheet from '@/components/DropdownSheet.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { SHORTCUTS, getShortcutCombo, matchesShortcut } from '@/utils/shortcuts'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { flattenCommandActions } from '@/utils/commandPalette'
import Icon from '@/components/Icon.vue'
import { useFittedActions } from '@/composables/fittedActions'
import { isMobileView } from '@/composables/settings'
import { getMovedActionGroups } from '@/utils/pageExtensions'
import { spriteIcon } from '@/utils/spriteIcon'

const props = defineProps({
  actions: { type: [Object, Array, undefined], default: () => [] },
  close: { type: Function, default: () => {} },
  // the page's own ⋯ items, after the script's: one ⋯ for both
  menuActions: { type: Array, default: () => [] },
})

// the page opens ⋯ from the `.` key; false when there is none; the header's
// right-click lists ⋯'s options
const menuOpen = defineModel('menuOpen', { type: Boolean, default: false })
defineExpose({
  hasMenu: computed(() => groupedActions.value.length > 0),
  menuOptions: computed(() => groupedActions.value),
})

// a script action's own key (Shift + a letter) runs it, in ⋯ or a menu too
const findKeyedAction = (event) =>
  flattenCommandActions(props.actions).find(
    (action) =>
      action.shortcut &&
      !action.disabled &&
      matchesShortcut(event, action.shortcut),
  )
useShortcut({
  match: findKeyedAction,
  action: (event) => findKeyedAction(event).onClick(props.close),
})

const normalActions = computed(() => {
  return props.actions.filter((action) => !action.group)
})

// only grouped actions with a button label stay out of ⋯
const mayShowMenu = computed(
  () =>
    props.menuActions.length > 0 ||
    props.actions.some((action) => !(action.group && action.buttonLabel)),
)

// buttons keep their labels; any number of them may move into ⋯
const row = useTemplateRef('row')
const { visible } = useFittedActions(
  row,
  () => normalActions.value.length,
  () => !isMobileView.value,
  () => 0,
  0,
)

const groupedWithLabelActions = computed(() => {
  let _actions = []

  props.actions
    .filter((action) => action.buttonLabel && action.group)
    .forEach((action) => {
      let groupIndex = _actions.findIndex((a) => a.label === action.buttonLabel)

      action.options = (action.options || action.items).map((item) => {
        return {
          ...item,
          icon: spriteIcon(item.icon),
          onClick: () => item.onClick(props.close),
        }
      })

      if (groupIndex > -1) {
        _actions[groupIndex].action.push(action)
      } else {
        _actions.push({
          label: action.buttonLabel,
          action: [action],
        })
      }
    })
  return _actions
})

const groupedActions = computed(() => {
  let _actions = getMovedActionGroups(
    normalActions.value,
    isMobileView.value ? 0 : visible.value,
    props.close,
  )
  if (isMobileView.value && groupedWithLabelActions.value.length) {
    groupedWithLabelActions.value.map((group) => {
      group.action.forEach((action) => _actions.push(action))
    })
  }

  props.actions
    .filter((action) => action.group && !action.buttonLabel)
    .forEach((action) => {
      action.options = (action.options || action.items).map((item) => {
        return {
          ...item,
          icon: spriteIcon(item.icon),
          onClick: () => item.onClick(props.close),
        }
      })
      _actions.push(action)
    })

  _actions.push(...getMenuGroups(props.menuActions))
  return _actions
})

// ⋯'s own items: a run of plain items is a group without a heading, and an
// item with `group` and `options` is a labelled section in its place
function getMenuGroups(items) {
  const groups = []
  let run = null
  for (const item of items) {
    if (item.group) {
      groups.push(item)
      run = null
      continue
    }
    if (!run) {
      run = { group: `More ${groups.length + 1}`, hideLabel: true, options: [] }
      groups.push(run)
    }
    run.options.push(item)
  }
  return groups
}
</script>
