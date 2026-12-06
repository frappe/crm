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
import {
  CreateRecordKey,
  RecordLinkKey,
  getFieldComponent,
} from '@framework/ui/FormLayout'
import { inject, provide } from 'vue'

const props = defineProps({
  /** The field as the panel decided it (see `panelField`), with a script's own `create`, `edit` or `link`. */
  field: { type: Object, required: true },
  /** The same field as the kit's node. */
  node: { type: Object, required: true },
  record: { type: Object, default: undefined },
  summaryOpensDetails: { type: Function, default: undefined },
})

const emit = defineEmits(['expand', 'button'])

const IN_PLACE = ['User', 'Dropdown']

const createRecord = inject(CreateRecordKey, null)
const recordLink = inject(RecordLinkKey, null)

// A script's `create` replaces quick entry and sets the value itself. It takes the typed
// text, which the kit puts last in `values`, after the field's filters.
provide(CreateRecordKey, {
  open(doctype, options) {
    if (!props.field.create) return createRecord?.open(doctype, options)
    props.field.create(Object.values(options.values).at(-1) ?? '', () => {})
    return Promise.resolve(null)
  },
  useRight: (doctype) => createRecord?.useRight(doctype),
})

// A script's `link` opens the value its own way, and `edit` edits it in place of a page.
provide(RecordLinkKey, {
  href(doctype, name) {
    const href = recordLink?.href(doctype, name)
    if (href || !props.field.edit) return href ?? null
    return `/app/${doctype.toLowerCase().replace(/ /g, '-')}/${encodeURIComponent(name)}`
  },
  open(doctype, name) {
    if (props.field.link) return props.field.link(name)
    if (props.field.edit) return props.field.edit(name)
    recordLink?.open(doctype, name)
  },
})
</script>
