import ShareDialog from '@/components/GenericRecord/people/ShareDialog.vue'
import { useRecordPeopleView } from '@/composables/recordPeople'
import { showComponentDialog } from '@/utils/componentDialogs'
import { markRaw } from 'vue'

/** Open a record's Share dialog, as its Shared with row does; `onChange` runs after each change. */
export function openShareDialog({ doctype, name, meta, title, onChange }) {
  const { people, permissions, copyLink } = useRecordPeopleView(doctype, name, {
    onChange,
  })
  showComponentDialog(
    ShareDialog,
    {
      doctype,
      name,
      title,
      isSubmittable: Boolean(meta?.is_submittable),
      permissions,
      // its computeds are read as refs, so the dialog list must not unwrap them
      actions: markRaw(people),
      onCopyLink: copyLink,
    },
    { model: 'open' },
  )
}
