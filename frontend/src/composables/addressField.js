import { useDoctypeModal } from '@/composables/doctypeModal'
import { createInDialog } from '@/utils/recordDialog'
import { useDocument } from '@/data/document'
import { useTelemetry } from '@framework/ui/telemetry'

/**
 * The `address` field item of a record's page script: Create New opens the
 * Address dialog, and a new address becomes the record's, saved at once; an
 * address shown opens to edit. The record's name is read when the dialog
 * opens, as a rename may change it.
 */
export function getAddressFieldItem(doctype) {
  return {
    create: (page) => (value, close) => {
      openAddressDialog(doctype, page.doc.name)
      close?.()
    },
    edit: (page) => (address) =>
      openAddressDialog(doctype, page.doc.name, address),
  }
}

function openAddressDialog(doctype, name, address = null) {
  if (address)
    return useDoctypeModal().showModal({ name: address, doctype: 'Address' })
  createInDialog('Address', {}, (created) => {
    useTelemetry().capture('address_created')
    const { document } = useDocument(doctype, name)
    document.doc.address = created.name
    document.save.submit()
  })
}
