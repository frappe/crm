<template>
  <EditValueModal
    v-if="showEditModal"
    v-model="showEditModal"
    :doctype="doctype"
    :selectedValues="selectedValues"
    @reload="reload"
  />
  <AssignmentModal
    v-if="showAssignmentModal"
    v-model="showAssignmentModal"
    v-model:assignees="bulkAssignees"
    :docs="selectedValues"
    :doctype="doctype"
    @reload="(docs) => reload(docs)"
  />
  <DeleteLinkedDocModal
    v-if="showDeleteDocModal.showLinkedDocsModal"
    v-model="showDeleteDocModal.showLinkedDocsModal"
    :doctype="props.doctype"
    :docname="showDeleteDocModal.docname"
    :reload="(docs) => reload(docs)"
  />
  <BulkDeleteLinkedDocModal
    v-if="showDeleteDocModal.showDeleteModal"
    v-model="showDeleteDocModal.showDeleteModal"
    :doctype="props.doctype"
    :items="showDeleteDocModal.items"
    :reload="(docs) => reload(docs)"
  />
  <BulkEmailModal
    v-if="showBulkEmailModal"
    v-model="showBulkEmailModal"
    :doctype="props.doctype"
    :selectedValues="selectedValues"
    @reload="reload"
  />
</template>

<script setup>
import EditValueModal from '@/components/Modals/EditValueModal.vue'
import AssignmentModal from '@/components/Modals/AssignmentModal.vue'
import BulkEmailModal from '@/components/Modals/BulkEmailModal.vue'
import { setupListCustomizations } from '@/utils'
import { globalStore } from '@/stores/global'
import { useTelemetry } from '@framework/ui/telemetry'
import { call, toast } from 'frappe-ui'
import { createToast, scriptToast } from '@/utils/scriptToast'
import { usersStore } from '@/stores/users'
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, default: '' },
  currentTab: { type: String, default: '' },
  options: {
    type: Object,
    default: () => ({
      hideEdit: false,
      hideDelete: false,
      hideAssign: false,
    }),
  },
})

const emit = defineEmits(['reload'])

const list = defineModel({ type: Object })

const router = useRouter()

const { $dialog, $socket } = globalStore()
const { capture } = useTelemetry()

const showEditModal = ref(false)
const showBulkEmailModal = ref(false)
const selectedValues = ref([])
const unselectAllAction = ref(() => {})
const showDeleteDocModal = ref({
  showLinkedDocsModal: false,
  showDeleteModal: false,
  docname: null,
})
function editValues(selections, unselectAll) {
  selectedValues.value = selections
  showEditModal.value = true
  unselectAllAction.value = unselectAll
}

function convertToDeal(selections, unselectAll) {
  $dialog({
    title: __('Convert to Deal'),
    message: __('Are you sure you want to convert {0} item(s) to deal(s)?', [
      selections.size,
    ]),
    variant: 'solid',
    theme: 'blue',
    actions: [
      {
        label: __('Convert'),
        variant: 'solid',
        onClick: async ({ close }) => {
          capture('bulk_convert_to_deal')
          try {
            const res = await call('crm.api.daily_allocation.bulk_convert_to_deal', {
              doctype: props.doctype,
              names: Array.from(selections),
            })
            if (res.converted > 0) {
              toast.success(__('Successfully converted {0} record(s) to deal(s).', [res.converted]))
            }
            if (res.errors && res.errors.length) {
              toast.warning(res.errors[0])
            }
            reload(unselectAll)
            close()
          } catch (err) {
            toast.error(err.message || __('Failed to convert to deal'))
          }
        },
      },
    ],
  })
}

function openBulkEmail(selections, unselectAll) {
  selectedValues.value = selections
  unselectAllAction.value = unselectAll
  showBulkEmailModal.value = true
}

const crmLeadStatuses = [
  'New',
  'Contacted',
  'Nurture',
  'Qualified',
  'Converted',
  'Unqualified',
  'Junk',
]

function getChangeStatusOptions(selections, unselectAll) {
  return crmLeadStatuses.map((st) => ({
    label: __(st),
    onClick: () => changeProspectStatus(selections, st, unselectAll),
  }))
}

async function changeProspectStatus(selections, newStatus, unselectAll) {
  try {
    const res = await call('crm.api.daily_allocation.change_prospect_status', {
      doctype: props.doctype,
      names: Array.from(selections),
      status: newStatus,
    })
    if (res.updated > 0) {
      toast.success(__('Updated CRM Lead status to {0} for {1} prospect(s)', [newStatus, res.updated]))
    }
    if (res.skipped > 0) {
      toast.warning(__('Skipped {0} record(s) without linked CRM Lead', [res.skipped]))
    }
    reload(unselectAll)
  } catch (error) {
    toast.error(error.message || __('Failed to update status'))
  }
}

async function changeOrganizationStatus(selections, newStatus, unselectAll) {
  try {
    const res = await call('crm.api.organization.bulk_update_organization_status', {
      names: Array.from(selections),
      status: newStatus,
    })
    toast.success(__('Updated status to {0} for {1} organization(s)', [newStatus, res.updated]))
    reload(unselectAll)
  } catch (error) {
    toast.error(error.message || __('Failed to update status'))
  }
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

function markAsDropped(selections, unselectAll) {
  $dialog({
    title: __('Mark as Dropped'),
    message: __(
      'Are you sure you want to mark {0} contact(s) as Dropped? They will appear only in the Dropped tab.',
      [selections.size],
    ),
    variant: 'solid',
    theme: 'red',
    actions: [
      {
        label: __('Mark as Dropped'),
        variant: 'solid',
        theme: 'red',
        onClick: async ({ close }) => {
          capture('bulk_mark_dropped')
          try {
            const res = await call('crm.api.contact.mark_contacts_dropped', {
              names: JSON.stringify(Array.from(selections)),
              dropped: 1,
            })
            toast.success(res?.message || __('Marked as Dropped'))
            reload(unselectAll)
            close()
          } catch (err) {
            toast.error(err.message || __('Failed to mark contacts as dropped'))
          }
        },
      },
    ],
  })
}

function restoreContacts(selections, unselectAll) {
  $dialog({
    title: __('Restore to Unassigned'),
    message: __(
      'Are you sure you want to restore {0} contact(s) to Unassigned?',
      [selections.size],
    ),
    variant: 'solid',
    theme: 'blue',
    actions: [
      {
        label: __('Restore'),
        variant: 'solid',
        theme: 'blue',
        onClick: async ({ close }) => {
          capture('bulk_restore_dropped')
          try {
            const res = await call('crm.api.contact.mark_contacts_dropped', {
              names: JSON.stringify(Array.from(selections)),
              dropped: 0,
            })
            toast.success(res?.message || __('Restored to Unassigned'))
            reload(unselectAll)
            close()
          } catch (err) {
            toast.error(err.message || __('Failed to restore contacts'))
          }
        },
      },
    ],
  })
}

const customBulkActions = ref([])
const customListActions = ref([])

function bulkActions(selections, unselectAll) {
  let actions = []
  const { isAdmin, isManager } = usersStore()
  const isSuperOrManager = isAdmin() || isManager()
  const restrictedDeleteDocs = ['Contact', 'CRM Organization', 'CRM Lead', 'CRM Daily Allocation']
  const canDelete = !restrictedDeleteDocs.includes(props.doctype) || isAdmin()

  if (!props.options.hideEdit) {
    actions.push({
      label: __('Edit'),
      onClick: () => editValues(selections, unselectAll),
    })
  }

  if (!props.options.hideDelete && canDelete) {
    actions.push({
      label: __('Delete'),
      onClick: () => deleteValues(selections, unselectAll),
    })
  }

  if (!props.options.hideAssign && isSuperOrManager) {
    actions.push({
      label: __('Assign To'),
      onClick: () => assignValues(selections, unselectAll),
    })
    actions.push({
      label: __('Clear Assignment'),
      onClick: () => clearAssignments(selections, unselectAll),
    })
  }

  if (props.doctype === 'CRM Lead' || props.doctype === 'Contact') {
    actions.push({
      label: __('Convert to Deal'),
      onClick: () => convertToDeal(selections, unselectAll),
    })
  }

  actions.push({
    label: __('Bulk Email'),
    onClick: () => openBulkEmail(selections, unselectAll),
  })

  if (props.doctype === 'CRM Lead') {
    actions.push({
      label: __('Change Status'),
      submenu: getChangeStatusOptions(selections, unselectAll),
    })
  }

  if (props.doctype === 'CRM Organization') {
    actions.push({
      label: __('Change Status'),
      submenu: [
        {
          label: __('Active'),
          onClick: () => changeOrganizationStatus(selections, 'Active', unselectAll),
        },
        {
          label: __('Inactive'),
          onClick: () => changeOrganizationStatus(selections, 'Inactive', unselectAll),
        },
      ],
    })
  }

  if (props.doctype === 'Contact' && isSuperOrManager) {
    if (props.currentTab === 'dropped') {
      actions.push({
        label: __('Restore to Unassigned'),
        onClick: () => restoreContacts(selections, unselectAll),
      })
    } else {
      actions.push({
        label: __('Mark as Dropped'),
        onClick: () => markAsDropped(selections, unselectAll),
      })
    }
  }

  customBulkActions.value.forEach((action) => {
    actions.push({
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
  })
  return actions
}

function reload(affectedItems, unselectAll) {
  if (typeof affectedItems === 'function') {
    unselectAll = affectedItems
    affectedItems = null
  }

  showDeleteDocModal.value = {
    showLinkedDocsModal: false,
    showDeleteModal: false,
    docname: null,
  }

  unselectAllAction.value?.()
  if (typeof unselectAll === 'function') {
    unselectAll()
  }

  // Optimistic UI update: immediately remove affected (deleted/assigned) records from the list
  if (
    affectedItems &&
    Array.isArray(affectedItems) &&
    affectedItems.length &&
    list.value?.data?.data &&
    Array.isArray(list.value.data.data)
  ) {
    const itemSet = new Set(affectedItems)
    list.value.data.data = list.value.data.data.filter(
      (item) => !itemSet.has(item.name),
    )
    if (typeof list.value.data.total_count === 'number') {
      list.value.data.total_count = Math.max(
        0,
        list.value.data.total_count - itemSet.size,
      )
    }
    if (typeof list.value.data.row_count === 'number') {
      list.value.data.row_count = list.value.data.data.length
    }
  }

  list.value?.reload()
  emit('reload', affectedItems)
}

onMounted(async () => {
  if (!list.value?.data) return
  let customization = await setupListCustomizations(list.value.data, {
    list: list.value,
    call,
    $dialog,
    $socket,
    router,
  })
  customBulkActions.value =
    customization?.bulkActions || list.value?.data?.bulkActions || []
  customListActions.value =
    customization?.actions || list.value?.data?.listActions || []
})

defineExpose({
  bulkActions,
  customListActions,
})
</script>
