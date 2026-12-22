import { useListCreate, useListScript } from '@/data/listScript'
import { sessionStore } from '@/stores/session'
import { recordRoute } from '@/utils/home'
import { getRowTitle } from '@/utils/inbox'
import { getLeadValues } from '@/utils/inboxUnmatched'
import { call, createResource, toast } from 'frappe-ui'
import {
  effectScope,
  inject,
  onScopeDispose,
  provide,
  reactive,
  ref,
  shallowRef,
} from 'vue'
import { useRouter } from 'vue-router'

const UNMATCHED = Symbol('inbox-unmatched')

/**
 * Link, Create lead and Discard on Unmatched rows, for the pane's buttons, a
 * row's menu and a phone's selection. Each takes the rows out of the list:
 * `removed(name)` runs for each once the server has it. Linking says where the
 * messages went, with Open. `acting` is true while one runs; `linking` holds
 * the rows the Link dialog is open for. The Inbox page provides it, the pane
 * injects it.
 */
export function provideUnmatchedActions(removed) {
  const router = useRouter()
  const acting = ref(false)
  const linking = shallowRef(null)
  const leadCreate = useLeadCreate()

  // the server takes 100 items a call; each batch leaves the list once it is done
  async function act(request, rows) {
    if (acting.value) return null
    acting.value = true
    try {
      for (let start = 0; start < rows.length; start += 100) {
        const batch = rows.slice(start, start + 100)
        await request(batch.map((row) => row.name))
        batch.forEach((row) => removed(row.name))
      }
      return true
    } catch (error) {
      toast.error(error.messages?.[0] || error.message || __('Error'))
      return null
    } finally {
      acting.value = false
    }
  }

  /** Move the rows' senders' messages onto `record` (`{ doctype, name, title }`). */
  async function link(rows, record, { addToRecord = true } = {}) {
    const done = await act(
      (items) =>
        call('crm.api.inbox.link', {
          items,
          reference_doctype: record.doctype,
          reference_name: record.name,
          add_to_record: addToRecord,
        }),
      rows,
    )
    if (!done) return false
    toast.success(__('Linked to {0}', [record.title || record.name]), {
      action: {
        label: __('Open'),
        onClick: () => router.push(recordRoute(record)),
      },
    })
    return true
  }

  const discard = (rows) =>
    act((items) => call('crm.api.inbox.discard', { items }), rows)

  /** A new lead from the row's sender, through the Leads list's create; the messages follow it. */
  async function createLead(row) {
    const lead = await leadCreate.create(getLeadValues(row))
    if (!lead?.name) return
    const record = {
      doctype: 'CRM Lead',
      name: lead.name,
      title: lead.lead_name || getRowTitle(row),
    }
    if (await link([row], record)) return
    toast.error(
      __('Created {0}, but its messages are still in Unmatched', [
        record.title,
      ]),
      {
        action: {
          label: __('Open'),
          onClick: () => router.push(recordRoute(record)),
        },
      },
    )
  }

  const actions = {
    acting,
    linking,
    link,
    discard,
    createLead,
    leadDialogs: leadCreate.dialogs,
    openLink: (rows) => (linking.value = rows),
  }
  provide(UNMATCHED, actions)
  return actions
}

export function useUnmatchedActions() {
  return inject(UNMATCHED)
}

/**
 * The row's possible leads and deals, best first (`get_possible_matches`):
 * one resource per row, kept across the pane and the Link dialog, so a
 * reopen draws at once. It loads on `fetch()`.
 */
export function usePossibleMatches(row) {
  return createResource({
    url: 'crm.api.inbox.get_possible_matches',
    method: 'GET',
    params: { item: row.name },
    cache: ['InboxPossibleMatches', sessionStore().user, row.name],
  })
}

// the Leads list's create, with its scripts, staying in the Inbox: made on
// first use, as the Inbox rarely needs it. A script's own create function or
// dialog gives no lead back: its messages stay Unmatched.
function useLeadCreate() {
  const scope = effectScope()
  onScopeDispose(() => scope.stop())
  const dialogs = shallowRef([])
  let creator = null

  function getCreator() {
    creator ||= scope.run(() => {
      const script = useListScript(
        'CRM Lead',
        reactive({ data: null, reload: () => {} }),
      )
      const created = useListCreate('CRM Lead', script, () => {})
      dialogs.value = [created.dialog]
      return created
    })
    return creator
  }

  return {
    dialogs,
    /** The new lead, once inserted; nothing when cancelled. */
    async create(values) {
      const done = await getCreator().create(values, { stay: true })
      return done?.result
    },
  }
}
