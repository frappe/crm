import NoteIcon from '@/components/Icons/NoteIcon.vue'
import { createInDialog } from '@/utils/recordDialog'
import { useTelemetry } from '@framework/ui/telemetry'
import { markRaw } from 'vue'

// A note opens and is created in its dialog over the list (views.json), which
// stays on the list after Create
export default {
  create: (page, values) =>
    createInDialog('FCRM Note', values, () =>
      useTelemetry().capture('note_created'),
    ),
  emptyState: {
    title: () => __('No notes yet'),
    description: () =>
      __(
        'Notes keep what you learned on a call or in a meeting next to the lead or deal it belongs to.',
      ),
    docsLink: 'https://docs.frappe.io/crm/note',
    icon: markRaw(NoteIcon),
  },
}
