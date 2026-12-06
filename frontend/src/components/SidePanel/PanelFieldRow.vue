<!-- One field of CRM's side panel, drawn through the field kit: a Button or HTML field across
     the panel, CRM's User, Dropdown and grouped Link in place, any other field in the kit's row. -->
<template>
  <div v-if="field.fieldtype === 'Button'" class="field">
    <ButtonControl
      :label="field.label"
      :icon="field.icon"
      :theme="getButtonTheme(field.button_color)"
      :variant="getButtonVariant(field.button_color)"
      :disabled="Boolean(field.read_only)"
      @click="emit('button', field)"
    />
  </div>
  <div v-else-if="field.fieldtype === 'HTML'" class="field">
    <component
      :is="getFieldComponent('HTML')"
      v-bind="node.ui?.props"
      :field="node"
    />
  </div>
  <InPlaceRow v-else-if="IN_PLACE.includes(node.fieldtype)" :field="node" />
  <InPlaceRow
    v-else-if="field.grouping"
    :field="node"
    :component="GroupedLinkField"
  />
  <SidePanelFieldRow
    v-else
    class="side-panel-row"
    :field="node"
    :record="record"
    :summaryOpensDetails="summaryOpensDetails"
    suppressMailto
    @expand="emit('expand', field)"
  />
</template>

<script setup>
import ButtonControl, {
  getButtonTheme,
  getButtonVariant,
} from '@/components/Controls/ButtonControl.vue'
import InPlaceRow from '@/components/SidePanel/InPlaceRow.vue'
import GroupedLinkField from '@/fieldKit/GroupedLinkField.vue'
import { SidePanelFieldRow } from '@framework/ui'
import { provideScriptLinks } from '@/fieldKit/scriptLinks'
import { getFieldComponent } from '@framework/ui/FormLayout'

const props = defineProps({
  /** The field as the panel decided it (see `shownField`), with a script's own `create`, `edit` or `link`. */
  field: { type: Object, required: true },
  /** The same field as the kit's node. */
  node: { type: Object, required: true },
  record: { type: Object, default: undefined },
  summaryOpensDetails: { type: Function, default: undefined },
})

const emit = defineEmits(['expand', 'button'])

const IN_PLACE = ['User', 'Dropdown']

provideScriptLinks(() => props.field)
</script>
