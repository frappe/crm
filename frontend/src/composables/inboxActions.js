import { sessionStore } from '@/stores/session'
import { call, toast } from 'frappe-ui'
import { ref } from 'vue'

/**
 * Done, Snooze, Move back to Inbox and Assign to me on Inbox items, the pane's
 * buttons and a list row's menu; all but Assign to me also take several rows
 * (a phone's selection).
 * Each takes the items out of the list: `removed(name)` runs for each once
 * the server has it (Assign to me only on an Unassigned item: a teammate keeps
 * theirs). `acting` is true while one runs.
 */
export function useInboxActions(removed) {
  const { user } = sessionStore()
  const acting = ref(false)

  async function act(method, params, items, { remove = true } = {}) {
    if (acting.value) return false
    acting.value = true
    try {
      await call(method, params)
      if (remove) [].concat(items).forEach((item) => removed(item.name))
      return true
    } catch (error) {
      toast.error(error.messages?.[0] || error.message || __('Error'))
      return false
    } finally {
      acting.value = false
    }
  }

  const names = (items) => [].concat(items).map((item) => item.name)

  /** One item or several. */
  const markDone = (items) =>
    act('crm.api.inbox.mark_done', { items: names(items) }, items)

  /** One item or several; `until` in the system's time zone, or `untilReply`. */
  const snooze = (items, { until, untilReply }) =>
    act(
      'crm.api.inbox.snooze',
      { items: names(items), until, until_reply: untilReply },
      items,
    )

  /** One snoozed item or several. */
  const unsnooze = (items) =>
    act('crm.api.inbox.unsnooze', { items: names(items) }, items)

  // the assignment gives the user an item of their own for the record
  async function assignToMe(item) {
    const params = {
      doctype: item.reference_doctype,
      name: item.reference_name,
      assign_to: [user],
    }
    const assigned = await act('frappe.desk.form.assign_to.add', params, item, {
      remove: !item.user,
    })
    if (assigned) toast.success(__('Assigned to you'))
  }

  return { acting, markDone, snooze, unsnooze, assignToMe }
}
