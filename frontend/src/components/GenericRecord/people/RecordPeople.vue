<!-- Assigned to and Shared with, at the top of a record's side panel (a phone shows RecordPeoplePhone).
     Assigning needs write permission and sharing needs share permission; without it a row only reads. -->
<template>
  <div class="flex flex-col gap-2">
    <PeopleRow :label="__('Assigned to')" icon="lucide-user">
      <AssigneePicker
        v-if="canAssign"
        :people="assignees"
        @assign="people.assign"
        @unassign="people.unassign"
      />
      <span v-else class="flex min-w-0 px-1.5 py-1">
        <PeopleAvatars :people="assignees" :placeholder="__('Not assigned')" />
      </span>
    </PeopleRow>
    <PeopleRow :label="__('Shared with')" icon="lucide-share-2">
      <button
        v-if="canShare"
        type="button"
        class="flex w-fit min-w-0 max-w-full items-center gap-1 rounded-4 px-1.5 py-1 transition hover:bg-surface-gray-2 focus-visible:focus-ring"
        :aria-label="__('Share {0}', [title])"
        @click="showShareDialog = true"
      >
        <PeopleAvatars :people="shared" :placeholder="__('Add people…')" />
      </button>
      <span v-else class="flex min-w-0 px-1.5 py-1">
        <PeopleAvatars :people="shared" :placeholder="__('Not shared')" />
      </span>
    </PeopleRow>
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
import AssigneePicker from '@/components/GenericRecord/people/AssigneePicker.vue'
import PeopleAvatars from '@/components/GenericRecord/people/PeopleAvatars.vue'
import PeopleRow from '@/components/GenericRecord/people/PeopleRow.vue'
import ShareDialog from '@/components/GenericRecord/people/ShareDialog.vue'
import { useRecordPeopleView } from '@/composables/recordPeople'
import { ref } from 'vue'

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
</script>
