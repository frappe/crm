<!-- The side panel's quick actions: a row that drops labels, then moves actions into
     ⋯ as the panel narrows; or a column of every action's icon down the collapsed
     strip. In the row, an action marked `menuOnly` is always in ⋯. -->
<template>
  <TooltipProvider :hoverDelay="0" :skipDelay="500">
    <!-- nothing may shrink: the row has to overflow for the fit to be measurable -->
    <div
      ref="row"
      class="flex items-center gap-1 [&>*]:shrink-0"
      :class="vertical ? 'flex-col' : 'w-full'"
    >
      <!-- a slot named after an action's key, or a script action's
           `component`, draws that action itself -->
      <template
        v-for="(action, index) in shown.slice(0, visible)"
        :key="action.key"
      >
        <slot :name="action.key" :action="action">
          <component
            :is="action.component"
            v-if="action.component && getScriptProps && !vertical"
            v-bind="getScriptProps(action, 'action')"
          />
          <!-- a labelled button's tooltip shows only its key -->
          <ShortcutTooltip
            v-else
            :label="__(action.label)"
            :combo="action.shortcut ? getShortcutCombo(action.shortcut) : ''"
            :side="vertical ? 'left' : 'top'"
            :disabled="index < labelled && !action.shortcut"
          >
            <Button
              :icon="index < labelled ? undefined : action.icon"
              :iconLeft="index < labelled ? action.icon : undefined"
              :label="__(action.label)"
              :variant="vertical ? 'ghost' : 'subtle'"
              :theme="action.theme"
              :disabled="Boolean(action.disabled)"
              @click="emit('run', action.key)"
            />
          </ShortcutTooltip>
        </slot>
      </template>
      <Dropdown v-if="overflow.length" :options="overflow" align="end">
        <Button
          icon="lucide-ellipsis"
          :label="__('More quick actions')"
          variant="subtle"
        />
      </Dropdown>
    </div>
  </TooltipProvider>
</template>

<script setup>
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { useFittedActions } from '@/composables/fittedActions'
import { getShortcutCombo } from '@/utils/shortcuts'
import { Dropdown, TooltipProvider } from 'frappe-ui'
import { computed, useTemplateRef } from 'vue'

const props = defineProps({
  /** `{ key, label, icon, iconOnly, menuOnly, theme, disabled, shortcut }` in row order (getPanelQuickActions). */
  actions: { type: Array, required: true },
  /** The collapsed strip: icons only, all of them. */
  vertical: { type: Boolean, default: false },
  /** The props a script action's `component` gets; without it, its button shows. */
  getScriptProps: { type: Function, default: null },
})

const emit = defineEmits(['run'])

// the collapsed strip has room for every action
const shown = computed(() =>
  props.vertical
    ? props.actions
    : props.actions.filter((action) => !action.menuOnly),
)
const row = useTemplateRef('row')
const { labelled, visible } = useFittedActions(
  row,
  () => shown.value.length,
  () => !props.vertical,
  () => shown.value.filter((action) => !action.iconOnly).length,
)

const overflow = computed(() =>
  [
    ...shown.value.slice(visible.value),
    ...props.actions.filter((action) => action.menuOnly && !props.vertical),
  ].map((action) => ({
    label: __(action.label),
    icon: action.icon,
    theme: action.theme,
    disabled: action.disabled,
    onClick: () => emit('run', action.key),
  })),
)
</script>
