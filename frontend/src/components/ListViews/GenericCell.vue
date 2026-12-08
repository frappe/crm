<template>
  <div v-if="cell.kind === 'title'" class="flex min-w-0 items-center gap-2">
    <Avatar
      v-if="cell.showAvatar"
      :image="cell.image"
      :label="cell.label || record.name"
      size="sm"
    />
    <span class="truncate text-base text-ink-gray-9">{{ cell.label }}</span>
    <TitleTags :tags="options.titleTags" :record="record" />
  </div>
  <Tooltip
    v-else-if="cell.kind === 'timestamp'"
    :text="timestamp.label"
    @click="filter"
  >
    <div class="truncate text-base text-ink-gray-7">
      {{ timestamp.timeAgo }}
    </div>
  </Tooltip>
  <Button
    v-else-if="cell.kind === 'like'"
    variant="ghost"
    :aria-label="isLiked ? __('Unlike') : __('Like')"
    @click.stop.prevent="emit('like', { name: record.name, liked: isLiked })"
  >
    <HeartIcon
      class="h-4 w-4"
      :class="isLiked ? 'fill-red-500 text-red-500' : ''"
    />
  </Button>
  <!-- a Link status with colours, as the record page draws it -->
  <div
    v-else-if="cell.kind === 'statusDot'"
    class="flex min-w-0 items-center gap-1.5"
    @click="filter"
  >
    <IndicatorIcon
      class="shrink-0"
      v-bind="getStatusDotProps(cell.color) || {}"
    />
    <span class="truncate text-base text-ink-gray-7">
      {{ isTranslatable(column.options) ? __(cell.label) : cell.label }}
    </span>
  </div>
  <SlaCell v-else-if="cell.kind === 'sla'" :record="record" @click="filter" />
  <div
    v-else-if="cell.kind === 'user'"
    class="flex min-w-0 items-center gap-2"
    @click="filter"
  >
    <UserAvatar class="shrink-0" :user="cell.value" size="sm" />
    <span class="truncate text-base text-ink-gray-7">{{ cell.label }}</span>
  </div>
  <WebsiteCell v-else-if="cell.kind === 'url'" :value="cell.value" />
  <div v-else-if="cell.kind === 'status'" @click="filter">
    <Badge
      v-if="cell.label"
      :label="__(cell.label)"
      variant="subtle"
      :theme="cell.theme"
    />
  </div>
  <AvatarStackCell
    v-else-if="cell.kind === 'avatars'"
    :users="cell.users"
    @click="filterAssignee"
  />
  <TagsCell
    v-else-if="cell.kind === 'tags'"
    :tags="cell.tags"
    @click="filter"
  />
  <div
    v-else-if="cell.kind === 'comments'"
    class="flex items-center gap-1 text-base text-ink-gray-5"
  >
    <template v-if="cell.label">
      <LucideMessageCircle class="size-3.5 shrink-0" />
      <span>{{ cell.label }}</span>
    </template>
  </div>
  <!-- the button acts on the value; a click on the value opens the row -->
  <div
    v-else-if="cell.kind === 'email' || cell.kind === 'phone'"
    class="flex min-w-0 items-center gap-1.5"
  >
    <FieldActionButtons
      :field="cell.field"
      :value="cell.value"
      :record="fieldRecord"
    />
    <span class="truncate text-base text-ink-gray-7">{{ cell.label }}</span>
  </div>
  <FormControl
    v-else-if="cell.kind === 'check'"
    type="checkbox"
    :modelValue="!!cell.value"
    :disabled="true"
    class="text-ink-gray-9"
    @click="filter"
  />
  <RatingInput
    v-else-if="cell.kind === 'rating'"
    :value="cell.value"
    class="!opacity-100 flex-nowrap overflow-auto"
    :disabled="true"
    @click="filter"
  />
  <Tooltip v-else-if="cell.tooltip" :text="cell.tooltip" @click="filter">
    <div class="truncate text-base text-ink-gray-7">{{ cell.label }}</div>
  </Tooltip>
  <div
    v-else-if="cell.label !== ''"
    class="truncate text-base text-ink-gray-7"
    @click="filter"
  >
    {{ isTranslatable(column.options) ? __(cell.label) : cell.label }}
  </div>
</template>

<script setup>
import HeartIcon from '@/components/Icons/HeartIcon.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import AvatarStackCell from '@/components/ListViews/cells/AvatarStackCell.vue'
import SlaCell from '@/components/ListViews/cells/SlaCell.vue'
import TagsCell from '@/components/ListViews/cells/TagsCell.vue'
import TitleTags from '@/components/ListViews/cells/TitleTags.vue'
import WebsiteCell from '@/components/ListViews/cells/WebsiteCell.vue'
import RatingInput from '@/components/Controls/RatingInput.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { getStatusDotProps } from '@/composables/useRecordStatus'
import { timestampCell } from '@/composables/useTimelinePreferences'
import { sessionStore } from '@/stores/session'
import { isTranslatable } from '@/utils'
import { getCell } from '@/utils/genericList'
import { FieldActionButtons } from '@framework/ui/components/Fields'
import { Avatar, Badge, FormControl, Tooltip } from 'frappe-ui'
import { computed } from 'vue'
import LucideMessageCircle from '~icons/lucide/message-circle'

const props = defineProps({
  column: { type: Object, required: true },
  record: { type: Object, required: true },
  // linkTitles, meta and formatters, as getCell takes them
  options: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['filter', 'like'])

const { user } = sessionStore()

const cell = computed(() => getCell(props.column, props.record, props.options))
const fieldRecord = computed(() => ({
  doctype: props.options.meta?.name,
  name: props.record.name,
  surface: 'list',
}))
const timestamp = computed(() => timestampCell(cell.value.value))
const isLiked = computed(() =>
  JSON.parse(cell.value.value || '[]').includes(user),
)

function filter(event) {
  emit('filter', { event, value: cell.value.value })
}

// a click on an avatar lists that person's records; on one person's name, theirs
function filterAssignee(event) {
  const { users } = cell.value
  const user =
    event.target.closest?.('[data-user]')?.dataset.user ||
    (users.length === 1 ? users[0] : null)
  if (user) emit('filter', { event, value: ['like', `%${user}%`] })
}
</script>
