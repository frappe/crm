import FollowUpSheet from '@/components/FollowUp/FollowUpSheet.vue'
import { showComponentDialog } from '@/utils/componentDialogs'

/** Open a phone's Follow up sheet for a record; `onCreated` gets the new task. */
export function openFollowUpSheet({ doctype, docname, title, onCreated }) {
  showComponentDialog(FollowUpSheet, { doctype, docname, title, onCreated })
}
