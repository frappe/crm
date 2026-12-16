import CallArea from '@/components/Activities/CallArea.vue'
import DeclinedCallIcon from '@/components/Icons/DeclinedCallIcon.vue'
import DotIcon from '@/components/Icons/DotIcon.vue'
import InboundCallIcon from '@/components/Icons/InboundCallIcon.vue'
import MissedCallIcon from '@/components/Icons/MissedCallIcon.vue'
import NoteIcon from '@/components/Icons/NoteIcon.vue'
import OutboundCallIcon from '@/components/Icons/OutboundCallIcon.vue'
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import CommentRow from '@/components/GenericRecord/timeline/CommentRow.vue'
import EmailRow from '@/components/GenericRecord/timeline/EmailRow.vue'
import NoteRow from '@/components/GenericRecord/timeline/NoteRow.vue'
import RecordEventRow from '@/components/GenericRecord/timeline/RecordEventRow.vue'
import SlaRow from '@/components/GenericRecord/timeline/SlaRow.vue'
import TaskRow from '@/components/GenericRecord/timeline/TaskRow.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import { defineAsyncComponent, h, markRaw } from 'vue'

/** Row types ActivityTimeline draws itself. */
export const BUILT_IN_TYPES = [
  'email',
  'comment',
  'log',
  'attachment_log',
  'tag_log',
  'version',
  'load_more',
]

// a row component gets { activity, tab }; an icon component gets { activity }
const CallRow = markRaw((props) =>
  h(CallArea, { activity: props.activity.data, class: 'w-full' }),
)
CallRow.props = ['activity', 'tab']

const CallIcon = markRaw(({ activity }) => {
  const { status, type } = activity.data
  if (status === 'No Answer') {
    return h(MissedCallIcon, { class: 'text-ink-red-5' })
  }
  const directionIcon = type === 'Incoming' ? InboundCallIcon : OutboundCallIcon
  const icon = status === 'Busy' ? DeclinedCallIcon : directionIcon
  return h(icon, { class: 'text-ink-gray-6' })
})
CallIcon.props = ['activity']

const SlaIcon = markRaw(({ activity }) =>
  h('span', {
    class: [
      'lucide-clock size-4',
      activity.data.late ? 'text-ink-red-5' : 'text-ink-gray-5',
    ],
    'aria-hidden': 'true',
  }),
)
SlaIcon.props = ['activity']

const NotePinIcon = markRaw(({ activity }) =>
  h('span', {
    class: [
      activity.data.pinned ? 'lucide-pin' : 'lucide-pin-off',
      'size-4 text-ink-gray-5',
    ],
    'aria-hidden': 'true',
  }),
)
NotePinIcon.props = ['activity']

const ConvertedIcon = markRaw(() =>
  h('span', {
    class: 'lucide-zap size-4 text-ink-gray-5',
    'aria-hidden': 'true',
  }),
)
ConvertedIcon.props = ['activity']

const RecordCreatedIcon = markRaw(() =>
  h(DotIcon, { class: 'text-ink-gray-3' }),
)
RecordCreatedIcon.props = ['activity']

function iconOf(Icon) {
  const component = markRaw(() => h(Icon, { class: 'text-ink-gray-6' }))
  component.props = ['activity']
  return component
}

/** The CRM renderers of the timeline's row types: `{ row, icon? }` per type. */
export const TIMELINE_ROWS = {
  // ActivityTimeline draws the author's avatar on the axis for these two
  email: { row: markRaw(EmailRow) },
  comment: { row: markRaw(CommentRow) },
  // a row of a dialog record names its doctype, whose dialog loads ahead
  call: { row: CallRow, icon: CallIcon, doctype: 'CRM Call Log' },
  note: { row: markRaw(NoteRow), icon: iconOf(NoteIcon), doctype: 'FCRM Note' },
  // a note pinned or unpinned: one line, which the Notes tab leaves out
  note_pin: { row: markRaw(NoteRow), icon: NotePinIcon },
  task: { row: markRaw(TaskRow), icon: iconOf(TaskIcon), doctype: 'CRM Task' },
  sla: { row: markRaw(SlaRow), icon: SlaIcon },
  converted: { row: markRaw(RecordEventRow), icon: ConvertedIcon },
  record_created: { row: markRaw(RecordEventRow), icon: RecordCreatedIcon },
  // a feed that merges the record's WhatsApp thread in, as the Inbox's does
  // loaded with the first such row, so a record page does not load the whatsapp app's bubble
  whatsapp: {
    row: markRaw(
      defineAsyncComponent(
        () => import('@/components/GenericRecord/timeline/WhatsAppRow.vue'),
      ),
    ),
    icon: iconOf(WhatsAppIcon),
  },
}

/**
 * The renderers with a doctype script's `timelineRows` over them. A script
 * gives a type a bare component (its row) or `{ row, icon }` (either one).
 */
export function getTimelineRows(overrides = {}, rows = TIMELINE_ROWS) {
  const merged = { ...rows }
  for (const [type, value] of Object.entries(overrides || {})) {
    if (!value) continue
    const isPair = Boolean(value.row || value.icon)
    merged[type] = isPair ? { ...rows[type], ...value } : { row: value }
  }
  return merged
}

/** Types among `activities` with no renderer that ActivityTimeline does not draw either. */
export function getPlainRowTypes(activities, rows) {
  const types = new Set(activities.map((activity) => activity.type))
  return [...types].filter(
    (type) => !rows[type] && !BUILT_IN_TYPES.includes(type),
  )
}
