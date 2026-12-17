<template>
  <RecordStatusPhone
    v-if="isPhone && kind"
    v-model:confirming="confirming"
    :label="phoneStatus.label"
    :theme="phoneStatus.theme"
    :color="phoneStatus.color"
    :options="phoneOptions"
    :disabled="kind === 'status' && !canSetStatus"
    :loading="running"
  />
  <!-- the badge after the title shows a status this picker cannot change -->
  <Dropdown
    v-else-if="hasStatusPicker"
    v-model:open="pickerOpen"
    :options="statusOptions"
    align="end"
  >
    <ShortcutTooltip
      :label="__('Change status')"
      :combo="getShortcutCombo(SHORTCUTS.status)"
    >
      <Button
        :label="currentStatus?.label || doc.status || __('Set status')"
        iconRight="lucide-chevron-down"
      >
        <template v-if="currentDot" #prefix>
          <IndicatorIcon v-bind="currentDot" />
        </template>
      </Button>
    </ShortcutTooltip>
  </Dropdown>

  <template v-else-if="kind === 'docstatus' && part !== 'picker'">
    <Button
      v-if="doc.docstatus === 0 && permissions.submit"
      variant="solid"
      :label="__('Submit')"
      :disabled="isDirty"
      :tooltip="isDirty ? __('Save your changes first') : undefined"
      :loading="running"
      @click="submit"
    />
    <Button
      v-else-if="doc.docstatus === 1 && permissions.cancel"
      theme="red"
      variant="subtle"
      :label="__('Cancel')"
      :loading="running"
      @click="cancel"
    />
    <Button
      v-else-if="doc.docstatus === 2 && permissions.amend"
      variant="solid"
      :label="__('Amend')"
      :loading="running"
      @click="amend"
    />
  </template>

  <!-- the state is the badge after the title; its transitions stay here -->
  <Dropdown
    v-else-if="hasWorkflowPicker"
    v-model:open="pickerOpen"
    :options="transitionOptions"
    align="end"
  >
    <ShortcutTooltip
      :label="__('Change status')"
      :combo="getShortcutCombo(SHORTCUTS.status)"
    >
      <Button
        :label="__('Actions')"
        iconRight="lucide-chevron-down"
        :loading="running"
      />
    </ShortcutTooltip>
  </Dropdown>
</template>

<script setup>
import RecordStatusPhone from '@/components/GenericRecord/phone/RecordStatusPhone.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { isPhone } from '@/composables/phone'
import { getStatusDotProps, getStatusIcon } from '@/composables/useRecordStatus'
import { getMeta } from '@/stores/meta'
import { createDialog } from '@/utils/dialogs'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import {
  canSetStatus as getCanSetStatus,
  getAmendedCopy,
  getDocstatusBadge,
  getWorkflow,
  getWorkflowStateTheme,
} from '@/utils/recordPage'
import { Dropdown, call, createResource, toast } from 'frappe-ui'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  meta: { type: Object, required: true },
  doc: { type: Object, required: true },
  permissions: { type: Object, required: true },
  isDirty: { type: Boolean, default: false },
  isLocked: { type: Boolean, default: false },
  /** useRecordStatus's kind: 'workflow', 'docstatus', 'status' or null. */
  statusKind: { type: String, default: null },
  /** useRecordStatus's options: `{ value, label, color }`. */
  statusOptions: { type: Array, default: () => [] },
  /**
   * A desktop header draws it twice: 'picker' (the status picker or the
   * workflow's actions, left of Save) and 'primary' (Submit, Cancel or Amend,
   * rightmost). Unset, it draws all of it.
   */
  part: { type: String, default: null },
})

const emit = defineEmits(['setStatus', 'changed'])

const router = useRouter()

const kind = computed(() => props.statusKind)
const workflow = computed(() => getWorkflow(props.meta))
const running = ref(false)

const canSetStatus = computed(() => getCanSetStatus(props.meta, props.isLocked))
const currentStatus = computed(() =>
  props.statusOptions.find((option) => option.value === props.doc.status),
)
const currentDot = computed(() => getStatusDotProps(currentStatus.value?.color))
const statusOptions = computed(() =>
  props.statusOptions.map((option) => ({
    label: option.label,
    value: option.value,
    icon: getStatusIcon(option.color),
    selected: option.value === props.doc.status,
    onClick: () => emit('setStatus', option.value),
  })),
)

// cached, so a record seen before draws its actions at once
const { doctype, name } = props.doc
const transitions = createResource({
  url: 'frappe.model.workflow.get_transitions',
  cache: ['WorkflowTransitions', doctype, name],
})

watch(
  () =>
    kind.value === 'workflow' && props.part !== 'primary' && props.doc.modified,
  (modified) => modified && transitions.fetch({ doc: { doctype, name } }),
  { immediate: true },
)

const stateTheme = computed(() =>
  getWorkflowStateTheme(
    props.meta,
    props.doc[workflow.value?.workflow_state_field],
  ),
)

const transitionActions = computed(() => {
  const actions = (transitions.data || []).map((transition) => ({
    label: __(transition.action),
    icon: 'lucide-arrow-right',
    disabled: props.isDirty,
    reason: props.isDirty ? __('Save your changes first') : '',
    onClick: () => applyTransition(transition.action),
  }))
  if (props.doc.docstatus === 2 && props.permissions.amend) {
    actions.push({
      label: __('Amend'),
      icon: 'lucide-copy-plus',
      onClick: amend,
    })
  }
  return actions
})

const transitionOptions = computed(() =>
  transitionActions.value.length
    ? transitionActions.value
    : [{ label: __('No actions for you'), disabled: true }],
)

// on a phone the status opens one sheet: the status options, or what can be done next
const phoneStatus = computed(() => {
  if (kind.value === 'docstatus') return getDocstatusBadge(props.doc.docstatus)
  if (kind.value === 'workflow') {
    const state = props.doc[workflow.value.workflow_state_field]
    return { label: state || __('No state'), theme: stateTheme.value }
  }
  return {
    label: currentStatus.value?.label || props.doc.status || __('Set status'),
    theme: 'gray',
    color: currentStatus.value?.color,
  }
})

const phoneOptions = computed(() => {
  if (kind.value === 'status') return statusOptions.value
  if (kind.value === 'workflow') return transitionOptions.value
  return docstatusOptions.value
})

const docstatusActions = computed(() => {
  const { docstatus } = props.doc
  const {
    submit: canSubmit,
    cancel: canCancel,
    amend: canAmend,
  } = props.permissions
  return [
    docstatus === 0 &&
      canSubmit && {
        label: __('Submit'),
        icon: 'lucide-arrow-right',
        disabled: props.isDirty,
        reason: props.isDirty ? __('Save your changes first') : '',
        onClick: submit,
      },
    docstatus === 1 &&
      canCancel && {
        label: __('Cancel'),
        icon: 'lucide-x',
        theme: 'red',
        onClick: cancel,
      },
    docstatus === 2 &&
      canAmend && {
        label: __('Amend'),
        icon: 'lucide-copy-plus',
        onClick: amend,
      },
  ].filter(Boolean)
})

const docstatusOptions = computed(() =>
  docstatusActions.value.length
    ? docstatusActions.value.map((action) => ({
        ...action,
        label: action.reason || action.label,
      }))
    : [
        {
          label: __('No actions for you'),
          icon: 'lucide-lock',
          disabled: true,
        },
      ],
)

/** What can be done next, for the palette: workflow transitions, or Submit, Cancel and Amend. A disabled one has a `reason`. */
const nextActions = computed(() => {
  if (kind.value === 'workflow') return transitionActions.value
  return kind.value === 'docstatus' ? docstatusActions.value : []
})

// the S key opens the status menu, or a workflow's Actions
const pickerOpen = ref(false)
const hasStatusPicker = computed(
  () =>
    kind.value === 'status' && canSetStatus.value && props.part !== 'primary',
)
const hasWorkflowPicker = computed(
  () => kind.value === 'workflow' && props.part !== 'primary',
)

defineExpose({
  nextActions,
  hasPicker: computed(
    () => !isPhone.value && (hasStatusPicker.value || hasWorkflowPicker.value),
  ),
  openPicker: () => (pickerOpen.value = true),
})

const confirming = ref(null)

function submit() {
  confirm(__('Submit {0}?', [props.doc.name]), __('Submit'), () =>
    runDocMethod('submit', __('Submitted')),
  )
}

function cancel() {
  // the dialog's own close reads as "cancel", so the action says what it does
  confirm(__('Cancel {0}?', [props.doc.name]), __('Cancel document'), () =>
    runDocMethod('cancel', __('Cancelled')),
  )
}

function applyTransition(action) {
  run(
    'frappe.model.workflow.apply_workflow',
    { doc: { doctype: props.doc.doctype, name: props.doc.name }, action },
    __('Done: {0}', [__(action)]),
  )
}

async function amend() {
  running.value = true
  try {
    const copy = getAmendedCopy(
      props.meta,
      props.doc,
      (doctype) => getMeta(doctype).doctypeMeta.value,
    )
    const amended = await call('frappe.client.insert', { doc: copy })
    router.push(getDoctypeRoute(props.doc.doctype, amended.name))
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not amend this record'))
  } finally {
    running.value = false
  }
}

// the server loads the record itself, so only what is saved is submitted
function runDocMethod(method, successMessage) {
  const { doctype, name } = props.doc
  return run(
    'run_doc_method',
    { dt: doctype, dn: name, method },
    successMessage,
  )
}

async function run(method, params, successMessage) {
  running.value = true
  try {
    await call(method, params)
    toast.success(successMessage)
    emit('changed')
  } catch (error) {
    toast.error(error.messages?.[0] || __('An error occurred'))
  } finally {
    running.value = false
  }
}

function confirm(title, label, onConfirm) {
  if (isPhone.value)
    return void (confirming.value = { title, label, onConfirm })
  createDialog({
    title,
    message: __('This cannot be undone.'),
    actions: [
      {
        label,
        variant: 'solid',
        onClick: ({ close }) => {
          close()
          onConfirm()
        },
      },
    ],
  })
}
</script>
