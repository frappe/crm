<!-- The side panel's quick actions: a row that drops labels, then moves actions into
     ⋯ as the panel narrows; or a column of icons down the collapsed strip. -->
<template>
  <TooltipProvider :hoverDelay="0" :skipDelay="500">
    <!-- nothing may shrink: the row has to overflow for the fit to be measurable -->
    <div
      ref="row"
      class="flex items-center gap-1 [&>*]:shrink-0"
      :class="vertical ? 'flex-col' : 'w-full'"
    >
      <Tooltip
        v-for="(action, index) in actions.slice(0, visible)"
        :key="action.key"
        :text="__(action.label)"
        :placement="vertical ? 'left' : 'top'"
        :disabled="index < labelled"
      >
        <Button
          :icon="index < labelled ? undefined : action.icon"
          :iconLeft="index < labelled ? action.icon : undefined"
          :label="__(action.label)"
          :variant="vertical ? 'ghost' : 'subtle'"
          @click="emit('run', action.key)"
        />
      </Tooltip>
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
import { useFittedActions } from '@/composables/fittedActions'
import { Dropdown, Tooltip, TooltipProvider } from 'frappe-ui'
import { computed, useTemplateRef } from 'vue'

const props = defineProps({
  /** `{ key, label, icon, iconOnly }` in row order (getPanelQuickActions). */
  actions: { type: Array, required: true },
  /** The collapsed strip: icons only, all of them. */
  vertical: { type: Boolean, default: false },
})

const emit = defineEmits(['run'])

const row = useTemplateRef('row')
const { labelled, visible } = useFittedActions(
  row,
  () => props.actions.length,
  () => !props.vertical,
  () => props.actions.filter((action) => !action.iconOnly).length,
)

const overflow = computed(() =>
  props.actions.slice(visible.value).map((action) => ({
    label: __(action.label),
    icon: action.icon,
    onClick: () => emit('run', action.key),
  })),
)
</script>
