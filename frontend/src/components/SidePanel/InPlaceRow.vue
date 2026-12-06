<!-- A side panel row whose CRM control stays drawn, as CRM's own pickers do: the User
     picker shows its avatar and availability dot, a Dropdown its primary value, a
     grouped Link its groups. -->
<template>
  <div class="side-panel-row">
    <SidePanelField
      :label="field.label"
      :required="field.reqd"
      :read-only="field.readOnly"
    >
      <div class="field min-w-0" :data-fieldname="field.fieldname">
        <component
          :is="component ?? getFieldComponent(field.fieldtype)"
          v-bind="field.ui?.props"
          :field="control"
          :modelValue="doc[field.fieldname]"
          panel
          :error-id="message ? messageId : undefined"
          @update:modelValue="(value) => update(field.fieldname, value)"
          @change="(value) => channel.commit(field.fieldname, value)"
        />
      </div>
    </SidePanelField>
    <span
      v-if="message"
      :id="messageId"
      class="ms-[138px] line-clamp-2 px-2 text-sm text-ink-red-6"
      :title="message"
    >
      {{ message }}
    </span>
  </div>
</template>

<script setup>
import { SidePanelField } from '@framework/ui'
import {
  CommitKey,
  NO_COMMIT,
  getFieldComponent,
} from '@framework/ui/FormLayout'
import { DocKey, FieldErrorsKey, UpdateKey } from '@framework/ui/fields'
import { computed, inject, useId } from 'vue'

const props = defineProps({
  field: { type: Object, required: true },
  /** Drawn instead of the registry's control, such as CRM's grouped Link. */
  component: { type: Object, default: null },
})

const doc = inject(DocKey)
const update = inject(UpdateKey)
const channel = inject(CommitKey, NO_COMMIT)
const errors = inject(FieldErrorsKey, null)
const messageId = useId()

// the row draws the label and the error, as the kit's row does
const control = computed(() => ({
  ...props.field,
  label: undefined,
  description: undefined,
  placeholder: props.field.placeholder || __('Add {0}...', [props.field.label]),
}))
const message = computed(() =>
  [errors?.value[props.field.fieldname] ?? []].flat().join(' '),
)
</script>

<style scoped>
/* CRM's pickers draw a ghost box; the row's box owns the hover fill and the focus ring. */
:deep(.dropdown-button) {
  border-color: transparent;
  background: transparent;
  box-shadow: none;
  padding-left: 8px !important;
  padding-right: 8px !important;
}

/* A chevron shows only while its row is open. */
.field:not(:focus-within):not(:has([data-state='open'], [aria-expanded='true']))
  :deep(.lucide-chevron-down) {
  visibility: hidden;
}
</style>
