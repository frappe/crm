<!-- A phone record's people pills under its title, in the row it shares with a script's header components:
     who it is assigned to and shared with, each a pill that opens its sheet.
     Without the permission to change it, a pill only shows people, and with nobody to show it is left out. -->
<template>
  <div v-if="pills.length" class="contents">
    <template v-if="pills.includes('assign')">
      <UserPickerSheet
        v-if="canAssign"
        :title="__('Assigned to')"
        :picked="assignees.map((person) => person.id)"
        offerMe
        @pick="people.assign"
        @unpick="people.unassign"
      >
        <template #default="{ open }">
          <button
            v-if="assignees.length"
            type="button"
            :class="[PILL, TAPPABLE]"
            :aria-expanded="open"
          >
            <span class="sr-only">{{ __('Assigned to') }}</span>
            <span class="lucide-user size-4 shrink-0 text-ink-gray-5" />
            <PeopleAvatars :people="assignees" :max="2" firstNames />
          </button>
          <Button
            v-else
            variant="outline"
            iconLeft="lucide-plus"
            :label="__('Assign')"
            :aria-expanded="open"
          />
        </template>
      </UserPickerSheet>
      <span v-else :class="PILL">
        <span class="sr-only">{{ __('Assigned to') }}</span>
        <span class="lucide-user size-4 shrink-0 text-ink-gray-5" />
        <PeopleAvatars :people="assignees" :max="2" firstNames />
      </span>
    </template>

    <template v-if="pills.includes('share')">
      <button
        v-if="canShare && shared.length"
        type="button"
        :class="[PILL, TAPPABLE]"
        @click="showShareDialog = true"
      >
        <span class="sr-only">{{ __('Shared with') }}</span>
        <span class="lucide-share-2 size-4 shrink-0 text-ink-gray-5" />
        <PeopleAvatars :people="shared" :max="2" firstNames />
      </button>
      <Button
        v-else-if="canShare"
        variant="outline"
        iconLeft="lucide-share-2"
        :label="__('Share')"
        @click="showShareDialog = true"
      />
      <span v-else :class="PILL">
        <span class="sr-only">{{ __('Shared with') }}</span>
        <span class="lucide-share-2 size-4 shrink-0 text-ink-gray-5" />
        <PeopleAvatars :people="shared" :max="2" firstNames />
      </span>
    </template>

    <ShareDialog
      v-if="canShare"
      v-model:open="showShareDialog"
      :doctype="doctype"
      :name="name"
      :title="title"
      :isSubmittable="Boolean(meta.is_submittable)"
      :permissions="permissions"
      :actions="people"
      @copyLink="copyLink"
    />
  </div>
</template>

<script setup>
import PeopleAvatars from '@/components/GenericRecord/people/PeopleAvatars.vue'
import ShareDialog from '@/components/GenericRecord/people/ShareDialog.vue'
import UserPickerSheet from '@/components/GenericRecord/people/UserPickerSheet.vue'
import { useRecordPeopleView } from '@/composables/recordPeople'
import { getPeoplePills } from '@/utils/recordPeople'
import { Button } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  meta: { type: Object, required: true },
  title: { type: String, required: true },
})

const emit = defineEmits(['changed'])

const {
  people,
  permissions,
  assignees,
  shared,
  canAssign,
  canShare,
  copyLink,
} = useRecordPeopleView(props.doctype, props.name, {
  onChange: () => emit('changed'),
})
const showShareDialog = ref(false)

const pills = computed(() =>
  getPeoplePills({
    canAssign: canAssign.value,
    canShare: canShare.value,
    assignees: assignees.value,
    shared: shared.value,
  }),
)

// an outline Button's look at the status pill's height; a Button's label clips avatars
const PILL =
  'flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-4 border border-outline-gray-2 bg-surface-base px-2 text-ink-gray-8'
const TAPPABLE =
  'transition-colors hover:border-outline-gray-3 active:bg-surface-gray-4 focus-visible:focus-ring'
</script>
