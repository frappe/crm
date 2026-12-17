import { useDoctypeModal } from '@/composables/doctypeModal'
import { createInDialog } from '@/utils/recordDialog'
import { sessionStore } from '@/stores/session'
import { useCrmOnboarding } from '@/composables/onboarding'
import { useTelemetry } from '@framework/ui/telemetry'
import { call, toast } from 'frappe-ui'
import { ref } from 'vue'

export function createFollowUp({ doctype, docname, title, dueDate }) {
  return call('frappe.client.insert', {
    doc: {
      doctype: 'CRM Task',
      ...followUpDefaults({ doctype, docname, title }),
      due_date: dueDate,
    },
  })
}

// Each place that adds a follow-up shows the same toast and records it the same way.
export function useAddFollowUp(source) {
  const { capture } = useTelemetry()

  // the onboarding status loads only when a follow-up is made: a feed of
  // emails would otherwise ask for it once per email
  function recordCreated(doctype) {
    useCrmOnboarding().completeStep('create_first_task')
    capture('follow_up_created', { doctype, ...(source && { source }) })
  }

  async function addFollowUp(fields) {
    const task = await createFollowUp(fields)
    toast.success(__('Follow-up added'))
    recordCreated(fields.doctype)
    return task
  }

  return { addFollowUp, recordCreated }
}

export function completeFollowUp(task) {
  return call('frappe.client.set_value', {
    doctype: 'CRM Task',
    name: task.name,
    fieldname: 'status',
    value: 'Done',
  })
}

export function rescheduleFollowUp(task, dueDate) {
  return call('frappe.client.set_value', {
    doctype: 'CRM Task',
    name: task.name,
    fieldname: { due_date: dueDate, all_day: 1 },
  })
}

/** Mark a follow-up done or move its date: `saving` while it runs, a toast when it fails, then `onChange`. */
export function useFollowUpChange(onChange) {
  const saving = ref(false)

  async function save(request) {
    saving.value = true
    try {
      await request
      onChange()
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not update the follow-up'))
    } finally {
      saving.value = false
    }
  }

  return {
    saving,
    markDone: (task) => save(completeFollowUp(task)),
    reschedule: (task, dueDate) => save(rescheduleFollowUp(task, dueDate)),
  }
}

/** Open a CRM Task in its form; `afterUpdate` runs once it saves. */
export function openTaskForm(task, afterUpdate) {
  const { showModal } = useDoctypeModal()
  showModal({
    name: task.name,
    doctype: 'CRM Task',
    title: 'Task',
    callbacks: { afterUpdate },
  })
}

export function openFollowUpForm({ doctype, docname, title, afterInsert }) {
  const defaults = followUpDefaults({ doctype, docname, title })
  createInDialog('CRM Task', defaults, afterInsert)
}

function followUpDefaults({ doctype, docname, title }) {
  return {
    title,
    status: 'Todo',
    priority: 'Low',
    all_day: 1,
    assigned_to: sessionStore().user,
    reference_doctype: docname ? doctype : null,
    reference_docname: docname || null,
  }
}
