<template>
  <template v-if="kind === 'status'">
    <Dropdown v-if="canSetStatus" :options="statusOptions" align="end">
      <Button
        :label="doc.status ? __(doc.status) : __('Set status')"
        iconRight="lucide-chevron-down"
      />
    </Dropdown>
    <Badge
      v-else-if="doc.status"
      :label="__(doc.status)"
      theme="gray"
      variant="subtle"
      size="lg"
    />
  </template>

  <template v-else-if="kind === 'docstatus'">
    <Badge
      :label="__(DOCSTATUS[doc.docstatus].label)"
      :theme="DOCSTATUS[doc.docstatus].theme"
      variant="subtle"
      size="lg"
    />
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

  <template v-else-if="kind === 'workflow'">
    <Dropdown :options="transitionOptions" align="end">
      <Button
        :label="doc[workflow.workflow_state_field] || __('No state')"
        iconRight="lucide-chevron-down"
        :loading="running"
      >
        <template #prefix>
          <span
            class="size-2 rounded-full"
            :class="`bg-surface-${stateTheme}-7`"
          />
        </template>
      </Button>
    </Dropdown>
  </template>
</template>

<script setup>
import { getMeta } from '@/stores/meta'
import { createDialog } from '@/utils/dialogs'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getAmendedCopy, getStatusKind, getWorkflow } from '@/utils/recordPage'
import { Badge, Dropdown, call, createResource, toast } from 'frappe-ui'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const DOCSTATUS = [
  { label: 'Draft', theme: 'gray' },
  { label: 'Submitted', theme: 'blue' },
  { label: 'Cancelled', theme: 'red' },
]
// Workflow State `style` to a frappe-ui theme
const STATE_THEMES = {
  Primary: 'blue',
  Info: 'blue',
  Success: 'green',
  Warning: 'amber',
  Danger: 'red',
  Inverse: 'gray',
}

const props = defineProps({
  meta: { type: Object, required: true },
  doc: { type: Object, required: true },
  permissions: { type: Object, required: true },
  isDirty: { type: Boolean, default: false },
  isLocked: { type: Boolean, default: false },
  // the status options a script offers, in its order; all of them when empty
  statuses: { type: Array, default: () => [] },
})

const emit = defineEmits(['setStatus', 'changed'])

const router = useRouter()

const kind = computed(() => getStatusKind(props.meta))
const workflow = computed(() => getWorkflow(props.meta))
const running = ref(false)

const statusField = computed(() =>
  props.meta.fields.find((field) => field.fieldname === 'status'),
)
const canSetStatus = computed(
  () => !props.isLocked && !statusField.value?.read_only,
)
const statusOptions = computed(() => {
  const options = (statusField.value?.options || '').split('\n')
  // a script's status is a name, or { name } as the docs show it
  const names = props.statuses.map((status) => status?.name ?? status)
  return (names.length ? names : options)
    .filter((status) => status && options.includes(status))
    .map((status) => ({
      label: __(status),
      onClick: () => emit('setStatus', status),
    }))
})

const transitions = createResource({
  url: 'frappe.model.workflow.get_transitions',
  makeParams: () => ({
    doc: { doctype: props.doc.doctype, name: props.doc.name },
  }),
})

watch(
  () => kind.value === 'workflow' && props.doc.modified,
  (modified) => modified && transitions.reload(),
  { immediate: true },
)

const stateTheme = computed(() => {
  const state = props.doc[workflow.value?.workflow_state_field]
  const style = props.meta.__workflow_docs?.find(
    (doc) => doc.doctype === 'Workflow State' && doc.name === state,
  )?.style
  return STATE_THEMES[style] || 'gray'
})

const transitionOptions = computed(() => {
  const options = (transitions.data || []).map((transition) => ({
    label: __(transition.action),
    icon: 'lucide-arrow-right',
    disabled: props.isDirty,
    onClick: () => applyTransition(transition.action),
  }))
  if (props.doc.docstatus === 2 && props.permissions.amend) {
    options.push({
      label: __('Amend'),
      icon: 'lucide-copy-plus',
      onClick: amend,
    })
  }
  if (!options.length) {
    options.push({ label: __('No actions for you'), disabled: true })
  }
  return options
})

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
