import { useDoctypeModal } from '@/composables/doctypeModal'
import { useDocument } from '@/data/document'
import { useTelemetry } from '@framework/ui/telemetry'

/**
 * The `address` field properties of a record script: Create New opens the
 * Address dialog, and a new address becomes the record's, saved at once; an
 * address shown opens to edit. `getName` reads the record's name when the
 * dialog opens, as a rename may change it.
 */
export function getAddressFieldProperties(doctype, getName) {
  return {
    create: (value, close) => {
      openAddressDialog(doctype, getName())
      close?.()
    },
    edit: (address) => openAddressDialog(doctype, getName(), address),
  }
}

function openAddressDialog(doctype, name, address = null) {
  useDoctypeModal().showModal({
    name: address,
    doctype: 'Address',
    callbacks: {
      afterInsert: (created) => {
        useTelemetry().capture('address_created')
        const { document } = useDocument(doctype, name)
        document.doc.address = created.name
        document.save.submit()
      },
    },
  })
}
