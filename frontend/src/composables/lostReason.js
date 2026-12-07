import LostReasonModal from '@/components/Modals/LostReasonModal.vue'
import LostReasonSheet from '@/components/Modals/LostReasonSheet.vue'
import { isPhone } from '@/composables/phone'
import { showComponentDialog } from '@/utils/componentDialogs'

/**
 * Ask why a record was lost: LostReasonModal on a desktop, a bottom sheet on
 * a phone. Resolves with `{ lost_reason, lost_notes }`, or null on Cancel.
 */
export function askLostReason(doctype) {
  return new Promise((resolve) => {
    showComponentDialog(isPhone.value ? LostReasonSheet : LostReasonModal, {
      doctype,
      onSave: resolve,
      onCancel: () => resolve(null),
    })
  })
}
