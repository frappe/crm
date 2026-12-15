<template>
  <div class="flex h-full min-h-0 flex-1 flex-col">
    <!-- empty, it pads as Attachments does, outside the feed's own padding,
         so the empty state stays put across tabs -->
    <div v-if="isEmpty" class="flex flex-1 flex-col pb-5">
      <EmptyState
        inline
        :name="__(label)"
        :title="emptyState.title"
        :description="emptyState.description"
        :icon="icon"
      >
        <template v-if="action?.label && !action.items" #actions>
          <Button
            variant="outline"
            :label="__(action.label)"
            iconLeft="lucide-plus"
            @click="emit('runAction', action)"
          />
        </template>
      </EmptyState>
    </div>
    <!-- on a phone the feed keeps the page's 16px margin (the rows' own px-6 dropped);
         wider, it keeps to the Details form's column, and 13px puts the 30px icon
         gutter's centre under the tab icons (20px + 8px) -->
    <TimelineContainer
      v-else
      class="px-4 sm:px-0 [&_.activity>div]:px-0 sm:[&_.activity-timeline>div]:mx-auto sm:[&_.activity-timeline>div]:w-full sm:[&_.activity-timeline>div]:max-w-3xl sm:[&_.activity-timeline>div]:pl-[13px] sm:[&_.activity-timeline>div]:pr-5"
    >
      <ActivityTimeline
        data-record-scroll
        class="pt-5"
        :style="bottomInset ? { paddingBottom: `${bottomInset}px` } : null"
        :activities="feed"
        :loading="loading"
        :paginate="paginate"
      >
        <template
          v-for="(renderer, type) in rows"
          :key="type"
          #[`item-${type}`]="{ activity }"
        >
          <!-- a task, note or call row has its dialog's menu -->
          <RecordRowMenu
            v-if="renderer.doctype && activity.data?.name"
            :doctype="renderer.doctype"
            :row="activity.data"
          >
            <component
              :is="renderer.row"
              :activity="activity"
              :tab="tab"
              @changed="reloadRecordActivities(doctype, name)"
            />
          </RecordRowMenu>
          <component
            :is="renderer.row"
            v-else
            :activity="activity"
            :tab="tab"
            @changed="reloadRecordActivities(doctype, name)"
          />
        </template>
        <template
          v-for="(renderer, type) in rowIcons"
          :key="type"
          #[`icon-${type}`]="{ activity }"
        >
          <component :is="renderer.icon" :activity="activity" />
        </template>
        <!-- a type nothing draws still shows, as one line -->
        <template
          v-for="type in plainTypes"
          :key="type"
          #[`item-${type}`]="{ activity }"
        >
          <TimelineLine
            :author="activity.author?.fullname"
            :timestamp="activity.timestamp"
          >
            {{ activity.data?.text || activity.data?.title }}
          </TimelineLine>
        </template>
        <template v-for="type in plainTypes" :key="type" #[`icon-${type}`]>
          <DotIcon class="text-ink-gray-3" />
        </template>
      </ActivityTimeline>
    </TimelineContainer>
  </div>
</template>

<script setup>
import {
  ActivityTimeline,
  TimelineContainer,
} from '@framework/ui/components/ActivityTimeline'
import DotIcon from '@/components/Icons/DotIcon.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import { getFromRecordRows } from '@/components/GenericRecord/timeline/fromRecord'
import {
  getPlainRowTypes,
  getTimelineRows,
} from '@/components/GenericRecord/timeline/rows'
import RecordRowMenu from '@/components/GenericRecord/timeline/RecordRowMenu.vue'
import TimelineLine from '@/components/GenericRecord/timeline/TimelineLine.vue'
import { reloadRecordActivities } from '@/data/recordActivities'
import { movePinnedToEnd } from '@/utils/recordPage'
import { preloadRecordDialog } from '@/utils/recordDialogOpen'
import { Button } from 'frappe-ui'
import { computed, provide, watchEffect } from 'vue'

const props = defineProps({
  /** The record whose feed this is. */
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  activities: { type: Array, required: true },
  /** The record's whole feed, when `activities` holds one tab's rows. */
  allActivities: { type: Array, default: null },
  loading: { type: Boolean, default: false },
  paginate: { type: Object, default: null },
  // the tab this feed fills: its value picks the empty state's words
  tab: { type: String, default: 'activity' },
  label: { type: String, default: 'Activity' },
  icon: { type: String, default: 'lucide-activity' },
  /** The tab's action, which its empty state offers. */
  action: { type: Object, default: null },
  /** Room kept clear at the feed's foot for the page's composer band. */
  bottomInset: { type: Number, default: 0 },
  /** Pinned rows sit at the feed's newest end, where it opens (the Notes tab). */
  pinnedLast: { type: Boolean, default: false },
  /** A doctype script's `timelineRows`: renderers by row type over CRM's. */
  timelineRows: { type: Object, default: null },
})

const emit = defineEmits(['runAction'])

// pinned rows move after the other record's rows are put in their block
const feed = computed(() => {
  const rows = getFromRecordRows(
    props.activities,
    props.allActivities || props.activities,
    { doctype: props.doctype, name: props.name },
  )
  return props.pinnedLast ? movePinnedToEnd(rows) : rows
})
// the email row's reply and follow-ups act on this record
provide(
  'timelineRecord',
  computed(() => ({ doctype: props.doctype, name: props.name })),
)
const rows = computed(() => getTimelineRows(props.timelineRows))
const rowIcons = computed(() =>
  Object.fromEntries(Object.entries(rows.value).filter(([, r]) => r.icon)),
)
// a row that opens a dialog record finds its form loaded
watchEffect(() => {
  for (const type of new Set(feed.value.map((activity) => activity.type)))
    preloadRecordDialog(rows.value[type]?.doctype)
})
const isEmpty = computed(() => !props.loading && !feed.value.length)
const plainTypes = computed(() => getPlainRowTypes(feed.value, rows.value))

const emptyState = computed(
  () =>
    ({
      activity: {
        title: __('No activity yet'),
        description: __(
          'Changes, emails and comments on this record show up here.',
        ),
      },
      emails: {
        title: __('No emails yet'),
        description: __('Emails sent to or from this record show up here.'),
      },
      comments: {
        title: __('No comments yet'),
        description: __('Comments on this record show up here.'),
      },
      calls: {
        title: __('No calls yet'),
        description: __('Calls with this record show up here.'),
      },
      tasks: {
        title: __('No tasks yet'),
        description: __('Tasks for this record show up here.'),
      },
      notes: {
        title: __('No notes yet'),
        description: __('Notes on this record show up here.'),
      },
    })[props.tab] || {
      title: __('No {0} yet', [__(props.label)]),
    },
)
</script>
