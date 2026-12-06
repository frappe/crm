<template>
  <div class="flex h-full min-h-0 flex-1 flex-col">
    <!-- on a phone the feed keeps the page's 16px margin (the rows' own px-6 dropped);
         wider, it keeps to the Details form's column -->
    <TimelineContainer
      class="px-4 sm:px-5 [&_.activity>div]:px-0 sm:[&_.activity-timeline>div]:mx-auto sm:[&_.activity-timeline>div]:w-full sm:[&_.activity-timeline>div]:max-w-3xl"
    >
      <ActivityTimeline
        data-record-scroll
        class="pt-5"
        :style="bottomInset ? { paddingBottom: `${bottomInset}px` } : null"
        :activities="feed.rows"
        :loading="loading"
        :paginate="paginate"
      >
        <template #before-row="{ activity }">
          <FromRecordBand
            v-if="feed.bands[activity.key]"
            :band="feed.bands[activity.key]"
            :doctype="doctype"
            :name="name"
          />
        </template>
        <template
          v-for="(renderer, type) in rows"
          :key="type"
          #[`item-${type}`]="{ activity }"
        >
          <component
            :is="renderer.row"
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
        <template #empty>
          <EmptyState
            inline
            :name="__(label)"
            :title="emptyState.title"
            :description="emptyState.description"
            :icon="icon"
          >
            <template v-if="emptyState.action" #actions>
              <Button
                :label="emptyState.action.label"
                :iconLeft="icon"
                @click="emit('action', emptyState.action.key)"
              />
            </template>
          </EmptyState>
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
import FromRecordBand from '@/components/GenericRecord/timeline/FromRecordBand.vue'
import { getFromRecordBands } from '@/components/GenericRecord/timeline/fromRecord'
import {
  getPlainRowTypes,
  getTimelineRows,
} from '@/components/GenericRecord/timeline/rows'
import TimelineLine from '@/components/GenericRecord/timeline/TimelineLine.vue'
import { reloadRecordActivities } from '@/data/recordActivities'
import { Button } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** The record whose feed this is. */
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  activities: { type: Array, required: true },
  /** The record's whole feed, when `activities` holds one tab's rows. */
  allActivities: { type: Array, default: null },
  loading: { type: Boolean, default: false },
  paginate: { type: Object, default: null },
  // the tab this feed fills: its value picks the empty state's words and action
  tab: { type: String, default: 'activity' },
  label: { type: String, default: 'Activity' },
  icon: { type: String, default: 'lucide-activity' },
  /** Room kept clear at the feed's foot for the page's composer band. */
  bottomInset: { type: Number, default: 0 },
  /** A doctype script's `timelineRows`: renderers by row type over CRM's. */
  timelineRows: { type: Object, default: null },
})

const emit = defineEmits(['action'])

const feed = computed(() =>
  getFromRecordBands(
    props.activities,
    props.allActivities || props.activities,
    props.doctype,
  ),
)
const rows = computed(() => getTimelineRows(props.timelineRows))
const rowIcons = computed(() =>
  Object.fromEntries(Object.entries(rows.value).filter(([, r]) => r.icon)),
)
const plainTypes = computed(() => getPlainRowTypes(feed.value.rows, rows.value))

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
        action: { key: 'email', label: __('New email') },
      },
      comments: {
        title: __('No comments yet'),
        description: __('Comment to discuss this record with your team.'),
        action: { key: 'comment', label: __('Comment') },
      },
    })[props.tab] || {
      title: __('No {0} yet', [__(props.label)]),
    },
)
</script>
