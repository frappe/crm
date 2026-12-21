import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { call, toast } from 'frappe-ui'
import { ref } from 'vue'

/**
 * Done, Snooze, Move back to Inbox, Assign to me and Reassign on Inbox items,
 * the pane's buttons and a list row's menu; Done, Snooze and Move back to
 * Inbox also take several rows (a phone's selection). Each but Reassign takes
 * the items out of the list: `removed(name)` runs for each once the server has
 * it (Assign to me only on an Unassigned item: a teammate keeps theirs).
 * `acting` is true while one runs.
 */
export function useInboxActions(removed) {
  const { user } = sessionStore()
  const acting = ref(false)

  async function act(request, items, { remove = true } = {}) {
    if (acting.value) return false
    acting.value = true
    try {
      await request()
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
    act(() => call('crm.api.inbox.mark_done', { items: names(items) }), items)

  /** One item or several; `until` in the system's time zone, or `untilReply`. */
  const snooze = (items, { until, untilReply }) =>
    act(
      () =>
        call('crm.api.inbox.snooze', {
          items: names(items),
          until,
          until_reply: untilReply,
        }),
      items,
    )

  /** One snoozed item or several. */
  const unsnooze = (items) =>
    act(() => call('crm.api.inbox.unsnooze', { items: names(items) }), items)

  // the assignment gives the user an item of their own for the record
  async function assignToMe(item) {
    const assigned = await act(() => assign(item, user), item, {
      remove: !item.user,
    })
    if (assigned) toast.success(__('Assigned to you'))
  }

  /**
   * Hand a teammate's item to `to`. `getAssignees` resolves to the record's
   * open assignees' IDs, read afresh. The holder is unassigned first, so the
   * record's owner field (lead_owner, deal_owner) follows to the new user; a
   * failed assign gives the item back to the holder. A record with no
   * assignees is its owner's: assigning `to` takes it from them. Resolves to
   * whether it worked.
   */
  async function reassign(item, to, getAssignees) {
    const reassigned = await act(
      async () => {
        const assignees = await getAssignees()
        const isAssignee = assignees.includes(item.user)
        if (isAssignee) await unassign(item, item.user)
        if (assignees.includes(to)) return
        try {
          await assign(item, to)
        } catch (error) {
          if (isAssignee) await assign(item, item.user).catch(() => {})
          throw error
        }
      },
      item,
      { remove: false },
    )
    if (reassigned)
      toast.success(
        to === user
          ? __('Assigned to you')
          : __('Reassigned to {0}', [usersStore().getUserLabel(to)]),
      )
    return reassigned
  }

  return { acting, markDone, snooze, unsnooze, assignToMe, reassign }
}

const assign = (item, user) =>
  call('frappe.desk.form.assign_to.add', {
    doctype: item.reference_doctype,
    name: item.reference_name,
    assign_to: [user],
  })

const unassign = (item, user) =>
  call('crm.api.record.remove_assignees', {
    doctype: item.reference_doctype,
    name: item.reference_name,
    assignees: [user],
  })
