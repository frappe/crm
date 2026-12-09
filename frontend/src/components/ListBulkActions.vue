<template>
  <EditValueModal
    v-if="showEditModal"
    v-model="showEditModal"
    :doctype="doctype"
    :selectedValues="selectedValues"
    :fieldname="editFieldname"
    @reload="reload"
  />
  <AssignmentModal
    v-if="showAssignmentModal"
    v-model="showAssignmentModal"
    v-model:assignees="bulkAssignees"
    :docs="selectedValues"
    :doctype="doctype"
    @reload="reload"
  />
  <DeleteLinkedDocModal
    v-if="showDeleteDocModal.showLinkedDocsModal"
    v-model="showDeleteDocModal.showLinkedDocsModal"
    :doctype="props.doctype"
    :docname="showDeleteDocModal.docname"
    :reload="reload"
  />
  <BulkDeleteLinkedDocModal
    v-if="showDeleteDocModal.showDeleteModal"
    v-model="showDeleteDocModal.showDeleteModal"
    :doctype="props.doctype"
    :items="showDeleteDocModal.items"
    :reload="reload"
  />
</template>

<script setup>
import EditValueModal from '@/components/Modals/EditValueModal.vue'
import AssignmentModal from '@/components/Modals/AssignmentModal.vue'
import { setupListCustomizations } from '@/utils'
import { warnOldListScripts } from '@/data/script'
import { globalStore } from '@/stores/global'
import { useTelemetry } from '@framework/ui/telemetry'
import { call, toast } from 'frappe-ui'
import { createToast, scriptToast } from '@/utils/scriptToast'
import { isPhone } from '@/composables/phone'
import { readonly, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, default: '' },
  options: {
    type: Object,
    default: () => ({
      hideEdit: false,
      hideDelete: false,
      hideAssign: false,
      // a generic list page adds these from the user's permissions
      showExport: false,
      showSubmit: false,
      showCancel: false,
    }),
  },
  // a class list script's bulkActions, after the old setupList ones
  scriptActions: { type: Array, default: () => [] },
})

const emit = defineEmits(['export'])

const BULK_UPDATE =
  'frappe.desk.doctype.bulk_update.bulk_update.submit_cancel_or_update_docs'

const list = defineModel({ type: Object })

const router = useRouter()

const { $dialog, $socket } = globalStore()
const { capture } = useTelemetry()

const showEditModal = ref(false)
const selectedValues = ref([])
const unselectAllAction = ref(() => {})
const showDeleteDocModal = ref({
  showLinkedDocsModal: false,
  showDeleteModal: false,
  docname: null,
})
// the field to edit, picked when a cell menu's "Set <field> for N" opens it
const editFieldname = ref('')

function editValues(selections, unselectAll, fieldname = '') {
  selectedValues.value = selections
  editFieldname.value = fieldname
  showEditModal.value = true
  unselectAllAction.value = unselectAll
}

// a cell menu's "Clear <field> for N": the bulk edit's update, with no value
async function clearValues(selections, unselectAll, fieldname) {
  unselectAllAction.value = unselectAll
  try {
    const failed = await call(BULK_UPDATE, {
      doctype: props.doctype,
      docnames: Array.from(selections),
      action: 'update',
      data: { [fieldname]: null },
    })
    // the names that failed, or none when the update runs in the background
    if (failed?.length) {
      toast.error(
        __('Could not clear {0} record(s): {1}', [
          failed.length,
          failed.join(', '),
        ]),
      )
    } else if (!Array.isArray(failed)) {
      toast.info(
        __(
          'Bulk operation is enqueued in background. Failures, if any, are recorded in Error Log.',
        ),
      )
    }
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not clear the values'))
  }
  reload()
}

function convertToDeal(selections, unselectAll) {
  $dialog({
    title: __('Convert to Deal'),
    message: __('Are you sure you want to convert {0} lead(s) to deal(s)?', [
      selections.size,
    ]),
    variant: 'solid',
    theme: 'blue',
    actions: [
      {
        label: __('Convert'),
        variant: 'solid',
        onClick: ({ close }) => {
          capture('bulk_convert_to_deal')
          Array.from(selections).forEach((name) => {
            call('crm.fcrm.doctype.crm_lead.crm_lead.convert_to_deal', {
              lead: name,
            }).then(() => {
              toast.success(__('Converted Successfully'))
              list.value.reload()
              unselectAll()
              close()
            })
          })
        },
      },
    ],
  })
}

function deleteValues(selections, unselectAll) {
  unselectAllAction.value = unselectAll

  const selectedDocs = Array.from(selections)
  if (selectedDocs.length == 1) {
    showDeleteDocModal.value = {
      showLinkedDocsModal: true,
      docname: selectedDocs[0],
    }
  } else {
    showDeleteDocModal.value = {
      showDeleteModal: true,
      items: selectedDocs,
    }
  }
}

const showAssignmentModal = ref(false)
const bulkAssignees = ref([])

function assignValues(selections, unselectAll) {
  showAssignmentModal.value = true
  selectedValues.value = selections
  unselectAllAction.value = unselectAll
}

function clearAssignments(selections, unselectAll) {
  $dialog({
    title: __('Clear Assignment'),
    message: __('Are you sure you want to clear assignment for {0} item(s)?', [
      selections.size,
    ]),
    variant: 'solid',
    theme: 'red',
    actions: [
      {
        label: __('Clear Assignment'),
        variant: 'solid',
        theme: 'red',
        onClick: ({ close }) => {
          capture('bulk_clear_assignment')
          call('frappe.desk.form.assign_to.remove_multiple', {
            doctype: props.doctype,
            names: JSON.stringify(Array.from(selections)),
            ignore_permissions: true,
          }).then(() => {
            toast.success(__('Assignment Cleared Successfully'))
            reload(unselectAll)
            close()
          })
        },
      },
    ],
  })
}

function submitOrCancel(action, selections, unselectAll) {
  const count = selections.size
  $dialog({
    title: action === 'submit' ? __('Submit') : __('Cancel'),
    message:
      action === 'submit'
        ? __('Submit {0} document(s)?', [count])
        : __('Cancel {0} submitted document(s)?', [count]),
    variant: 'solid',
    theme: action === 'submit' ? 'blue' : 'red',
    actions: [
      {
        label: action === 'submit' ? __('Submit') : __('Cancel'),
        variant: 'solid',
        theme: action === 'submit' ? 'blue' : 'red',
        onClick: ({ close }) => {
          call(
            'frappe.desk.doctype.bulk_update.bulk_update.submit_cancel_or_update_docs',
            {
              doctype: props.doctype,
              docnames: Array.from(selections),
              action,
            },
          )
            .then((failed) => {
              showSubmitOrCancelResult(action, failed, count)
              reload(unselectAll)
            })
            .finally(close)
        },
      },
    ],
  })
}

// Frappe returns the names that failed, or nothing when it queued a large batch
function showSubmitOrCancelResult(action, failed, count) {
  if (failed == null) {
    toast.info(__('{0} document(s) queued', [count]))
  } else if (failed.length) {
    toast.error(__('{0} of {1} document(s) failed', [failed.length, count]))
  } else if (action === 'submit') {
    toast.success(__('Submitted {0} document(s)', [count]))
  } else {
    toast.success(__('Cancelled {0} document(s)', [count]))
  }
}

const customBulkActions = ref([])
const customListActions = ref([])

// each action's `key` names it apart from its translated label; a script's is 'script'
function bulkActions(selections, unselectAll) {
  let actions = []

  if (!props.options.hideEdit) {
    actions.push({
      key: 'edit',
      label: __('Edit'),
      onClick: () => editValues(selections, unselectAll),
    })
  }

  if (!props.options.hideDelete) {
    actions.push({
      key: 'delete',
      label: __('Delete'),
      onClick: () => deleteValues(selections, unselectAll),
    })
  }

  if (!props.options.hideAssign) {
    actions.push({
      key: 'assign',
      label: __('Assign To'),
      onClick: () => assignValues(selections, unselectAll),
    })
    actions.push({
      key: 'clear_assignment',
      label: __('Clear Assignment'),
      onClick: () => clearAssignments(selections, unselectAll),
    })
  }

  if (props.options.showExport) {
    actions.push({
      key: 'export',
      label: __('Export'),
      onClick: () => emit('export', selections),
    })
  }

  if (props.options.showSubmit) {
    actions.push({
      key: 'submit',
      label: __('Submit'),
      onClick: () => submitOrCancel('submit', selections, unselectAll),
    })
  }

  if (props.options.showCancel) {
    actions.push({
      key: 'cancel',
      label: __('Cancel'),
      onClick: () => submitOrCancel('cancel', selections, unselectAll),
    })
  }

  if (props.doctype === 'CRM Lead') {
    actions.push({
      key: 'convert_to_deal',
      label: __('Convert to Deal'),
      onClick: () => convertToDeal(selections, unselectAll),
    })
  }

  for (const action of [...customBulkActions.value, ...props.scriptActions]) {
    actions.push({
      key: 'script',
      label: __(action.label),
      onClick: () =>
        action.onClick({
          list: list.value,
          selections,
          unselectAll,
          call,
          createToast,
          toast: scriptToast,
          $dialog,
          router,
        }),
    })
  }
  return actions
}

function reload(unselectAll) {
  showDeleteDocModal.value = {
    showLinkedDocsModal: false,
    showDeleteModal: false,
    docname: null,
  }

  unselectAllAction.value?.()
  unselectAll?.()
  list.value?.reload()
}

// an old setupList script runs once the list has data, which the generic list
// gets only after this mounts
let isSetUp = false
watch(
  () => list.value?.data,
  (data) => {
    if (!data || isSetUp) return
    isSetUp = true
    setupOldListScript()
  },
  { immediate: true },
)

async function setupOldListScript() {
  warnOldListScripts(props.doctype, list.value.data.list_script)
  let customization = await setupListCustomizations(list.value.data, {
    list: list.value,
    call,
    $dialog,
    $socket,
    router,
    // list.js reads the phone layout; it cannot change it
    isPhone: readonly(isPhone),
  })
  customBulkActions.value =
    customization?.bulkActions || list.value?.data?.bulkActions || []
  customListActions.value =
    customization?.actions || list.value?.data?.listActions || []
}

defineExpose({
  bulkActions,
  editValues,
  clearValues,
  customListActions,
})
</script>
