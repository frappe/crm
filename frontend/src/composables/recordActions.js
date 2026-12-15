import { openCustomizeDialog } from '@/components/CustomizeDialog/customizeDialog'
import { isPhone } from '@/composables/phone'
import { isMobileView } from '@/composables/settings'
import { deleteDocument } from '@/data/document'
import { getHeaderItems } from '@/data/scriptSettings'
import { usersStore } from '@/stores/users'
import { copyToClipboard } from '@/utils'
import { createDialog } from '@/utils/dialogs'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { announceRecordDialogWrite, openFullPage } from '@/utils/recordDialog'
import { getRecordDialogActions } from '@/utils/recordDialogActions'
import { withoutPlacedItems } from '@/utils/recordBody'
import { SHORTCUTS } from '@/utils/shortcuts'
import { call, toast } from 'frappe-ui'
import { computed, nextTick, toValue } from 'vue'
import { useRouter } from 'vue-router'

/**
 * Ask "Delete this <label>?", then delete the record, toast and announce the
 * write (the lists under it reload), then run `onDeleted`. `label` is one
 * record's name, such as "Note". `closesByBack`: the host closes by Back, so
 * the confirm takes no history entry.
 */
export function confirmRecordDelete({
  doctype,
  name,
  label,
  closesByBack = false,
  onDeleted = () => {},
}) {
  createDialog({
    title: __('Delete this {0}?', [label.toLowerCase()]),
    message: __('This cannot be undone.'),
    size: 'sm',
    closeOnBack: !closesByBack,
    actions: [
      { label: __('Cancel'), onClick: ({ close }) => close() },
      {
        label: __('Delete'),
        variant: 'solid',
        theme: 'red',
        onClick: async ({ close }) => {
          await deleteDocument(doctype, name)
          close()
          toast.success(__('{0} deleted', [label]))
          announceRecordDialogWrite(doctype)
          onDeleted()
        },
      },
    ],
  })
}

/**
 * A record's actions as its dialog draws them: `{ footer, menu }`
 * (getRecordDialogActions). The record dialog and a kanban card's ⋯ both read
 * them, so the two never differ.
 *
 * `document` and `permissions` are useDocument's. `name`, `title` (one record's
 * name, translated), `isSaved`, `first` and `hasFooter` may be refs or getters.
 * `hasFullPage` adds Open full page. `close` closes the host; `onLeave` runs
 * before the host leaves on its own (Open full page, Delete). `closesByBack`:
 * the host closes by Back, so the delete confirm takes no history entry, which
 * would take that Back. `keepHeaderItem(item, doc)`: false leaves a header
 * item out, as a timeline row's Open Deal on that deal's own page.
 * `hideUnder(isHidden)`: Edit fields hides the host under the Customize dialog
 * and shows it again once that closes (or closes it, the record gone by
 * then); without it, Edit fields closes the host.
 */
export function useRecordActions({
  doctype,
  name,
  title,
  document,
  permissions,
  isSaved = true,
  hasFullPage = false,
  closesByBack = false,
  first = [],
  hasFooter = () => !isPhone.value,
  close = () => {},
  onLeave = () => {},
  keepHeaderItem = () => true,
  hideUnder = null,
}) {
  const router = useRouter()
  const { isManager } = usersStore()

  function copyLink() {
    const route = getDoctypeRoute(doctype, toValue(name))
    copyToClipboard(new URL(router.resolve(route).href, location.origin).href)
  }

  // the record dialog's Customize part: its Quick Entry layout
  function openLayout() {
    const record = toValue(name)
    openCustomizeDialog({
      doctype,
      docname: record,
      doc: document.doc,
      initialPart: 'Quick Entry',
      afterClose: hideUnder && (() => showAgain(record)),
    })
    if (hideUnder) hideUnder(true)
    else nextTick(close)
  }

  // a record deleted while the Customize dialog was open is not shown again
  async function showAgain(record) {
    const count = await call('frappe.client.get_count', {
      doctype,
      filters: { name: record },
    })
    if (count) hideUnder(false)
    else close()
  }

  // the full page takes the record with any unsaved edits, so nothing is asked
  function showFullPage(event) {
    // a router guard runs after this tick, so the host knows before it asks
    if (openFullPage(router, doctype, toValue(name), event)) onLeave()
  }

  function confirmDelete() {
    confirmRecordDelete({
      doctype,
      name: toValue(name),
      label: toValue(title),
      closesByBack,
      onDeleted: () => {
        onLeave()
        close()
      },
    })
  }

  return computed(() => {
    const saved = toValue(isSaved)
    return getRecordDialogActions({
      // a header item its body places draws only beside the body
      headerItems: withoutPlacedItems(
        getHeaderItems(document),
        document.body?.header,
      ).filter((item) => keepHeaderItem(item, document.doc)),
      quickActions: saved ? document.quickActions || [] : [],
      hasFooter: toValue(hasFooter),
      close,
      first: toValue(first),
      groups: [
        [
          saved && {
            label: __('Copy link'),
            icon: 'lucide-link',
            onClick: copyLink,
          },
          isManager() &&
            !isMobileView.value && {
              label: __('Edit fields'),
              icon: 'lucide-layout-panel-left',
              onClick: openLayout,
            },
          hasFullPage && {
            label: __('Open full page'),
            icon: 'lucide-maximize-2',
            onClick: showFullPage,
          },
        ],
        [
          saved &&
            permissions.data?.permissions?.delete && {
              label: __('Delete'),
              icon: 'lucide-trash-2',
              theme: 'red',
              shortcut: SHORTCUTS.deleteRecord,
              onClick: confirmDelete,
            },
        ],
      ],
    })
  })
}
