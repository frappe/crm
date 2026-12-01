<!-- Assigned to and Shared with, at the top of a record's side panel (or its phone Details sheet).
     Assigning needs write permission and sharing needs share permission; without it a row only reads. -->
<template>
  <div class="flex flex-col gap-0.5">
    <PeopleRow :label="__('Assigned to')" icon="lucide-user">
      <UserPickerSheet
        v-if="canAssign && isPhone"
        :title="__('Assigned to')"
        :picked="assignees.map((person) => person.id)"
        offerMe
        @pick="people.assign"
        @unpick="people.unassign"
      >
        <template #default="{ open }">
          <button
            type="button"
            class="flex w-fit min-w-0 max-w-full items-center gap-1 rounded-4 px-1.5 py-1.5"
            :aria-label="__('Assign to…')"
            :aria-expanded="open"
          >
            <PeopleAvatars
              :people="assignees"
              :placeholder="__('Add people…')"
            />
            <span
              v-if="assignees.length"
              class="lucide-chevron-right size-4 shrink-0 text-ink-gray-4"
              aria-hidden="true"
            />
          </button>
        </template>
      </UserPickerSheet>
      <AssigneePicker
        v-else-if="canAssign"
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
import UserPickerSheet from '@/components/GenericRecord/people/UserPickerSheet.vue'
import { isPhone } from '@/composables/phone'
import { useRecordPeople } from '@/composables/recordPeople'
import { useDocument } from '@/data/document'
import { usersStore } from '@/stores/users'
import { copyToClipboard } from '@/utils'
import { computed, ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  meta: { type: Object, required: true },
  title: { type: String, required: true },
})

const emit = defineEmits(['changed'])

const { getUser } = usersStore()
const people = useRecordPeople(props.doctype, props.name, {
  onChange: () => emit('changed'),
})
const showShareDialog = ref(false)

const { permissions: permissionsResource } = useDocument(
  props.doctype,
  props.name,
)
const permissions = computed(() => permissionsResource.data?.permissions || {})

const canAssign = computed(() => Boolean(permissions.value.write))
const canShare = computed(() => Boolean(permissions.value.share))

const assignees = computed(() =>
  (people.assignees.data || []).map((assignee) => ({
    id: assignee.name,
    name: assignee.label || assignee.name,
    image: assignee.image,
  })),
)

function copyLink() {
  copyToClipboard(window.location.href.split('#')[0])
}

const shared = computed(() => [
  ...(people.everyoneLevel.value
    ? [{ id: 'everyone', name: __('Everyone'), icon: 'lucide-globe' }]
    : []),
  ...people.sharedPeople.value.map(({ user }) => ({
    id: user,
    name: getUser(user).full_name,
    image: getUser(user).user_image,
  })),
])
</script>
