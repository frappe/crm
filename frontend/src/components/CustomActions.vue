<template>
  <template v-if="normalActions.length && !isMobileView">
    <Button
      v-for="action in normalActions"
      :key="action.label"
      :label="action.label"
      :disabled="Boolean(action.disabled)"
      @click="action.onClick(close)"
    >
      <template v-if="action.icon" #prefix>
        <Icon :icon="action.icon" class="h-4 w-4" />
      </template>
    </Button>
  </template>
  <DropdownSheet
    v-if="groupedActions.length"
    :options="groupedActions"
    :title="__('Actions')"
  >
    <Button icon="lucide-more-horizontal" label="" />
  </DropdownSheet>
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
import { computed } from 'vue'
import { Dropdown } from 'frappe-ui'
import DropdownSheet from '@/components/DropdownSheet.vue'
import Icon from '@/components/Icon.vue'
import { isMobileView } from '@/composables/settings'
import { spriteIcon } from '@/utils/spriteIcon'

const props = defineProps({
  actions: { type: [Object, Array, undefined], default: () => [] },
  close: { type: Function, default: () => {} },
})

const normalActions = computed(() => {
  return props.actions.filter((action) => !action.group)
})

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
  let _actions = []
  let _normalActions = normalActions.value

  if (isMobileView.value && _normalActions.length) {
    _actions.push({
      group: __('Actions'),
      hideLabel: true,
      options: _normalActions.map((action) => ({
        label: action.label,
        onClick: () => action.onClick(props.close),
        icon: spriteIcon(action.icon),
      })),
    })
  }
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

  return _actions
})
</script>
