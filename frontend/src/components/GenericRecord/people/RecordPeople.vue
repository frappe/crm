<!-- Assigned to and Shared with, at the top of a record's side panel (a phone shows RecordPeoplePhone).
     Assigning needs write permission and sharing needs share permission; without it a row only reads. -->
<template>
  <!-- a right-click: Assign, Assign to me, Share…, then Arrange page -->
  <ActionContextMenu :groups="menuGroups">
    <div class="flex min-w-0 grow flex-col gap-2">
      <PeopleRow :label="__('Assigned to')" icon="lucide-user">
        <AssigneePicker
          v-if="canAssign"
          :people="assignees"
          @assign="people.assign"
          @unassign="people.unassign"
        />
        <span v-else class="flex min-w-0 px-1.5 py-1">
          <PeopleAvatars
            :people="assignees"
            :placeholder="__('Not assigned')"
          />
        </span>
      </PeopleRow>
      <PeopleRow :label="__('Shared with')" icon="lucide-share-2">
        <button
          v-if="canShare"
          type="button"
          class="flex w-fit min-w-0 max-w-full items-center gap-1 rounded-4 px-1.5 py-1 transition hover:bg-surface-gray-2 focus-visible:focus-ring"
          :aria-label="__('Share {0}', [title])"
          @click="share"
        >
          <PeopleAvatars :people="shared" :placeholder="__('Add people…')" />
        </button>
        <span v-else class="flex min-w-0 px-1.5 py-1">
          <PeopleAvatars :people="shared" :placeholder="__('Not shared')" />
        </span>
      </PeopleRow>
    </div>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import {
  groupsOf,
  menuShortcut,
  useRecordMenu,
} from '@/components/ContextMenu/recordMenu'
import AssigneePicker from '@/components/GenericRecord/people/AssigneePicker.vue'
import PeopleAvatars from '@/components/GenericRecord/people/PeopleAvatars.vue'
import PeopleRow from '@/components/GenericRecord/people/PeopleRow.vue'
import { openShareDialog } from '@/components/GenericRecord/people/shareDialog'
import {
  useAssignPickerOpen,
  useRecordPeopleView,
} from '@/composables/recordPeople'
import { usersStore } from '@/stores/users'
import { SHORTCUTS } from '@/utils/shortcuts'
import { computed } from 'vue'

// as a side panel section it also gets the section and the record, which it does not draw
defineOptions({ inheritAttrs: false })

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  meta: { type: Object, required: true },
  title: { type: String, required: true },
})

const emit = defineEmits(['changed'])

const { people, assignees, shared, canAssign, canShare } = useRecordPeopleView(
  props.doctype,
  props.name,
  {
    onChange: () => emit('changed'),
  },
)

function share() {
  openShareDialog({
    ...props,
    onChange: () => emit('changed'),
  })
}

// the A and I keys' and the share button's actions
const pickerOpen = useAssignPickerOpen()
const menu = useRecordMenu()
const menuGroups = computed(() => {
  if (!menu.isOn()) return []
  const me = usersStore().getUser('')?.name
  const isAssigned = assignees.value.some((assignee) => assignee.id === me)
  return groupsOf(
    [
      canAssign.value && {
        label: __('Assign'),
        icon: 'lucide-user-plus',
        shortcut: menuShortcut(SHORTCUTS.assign),
        onClick: () => (pickerOpen.value = true),
      },
      canAssign.value &&
        me &&
        !isAssigned && {
          label: __('Assign to me'),
          icon: 'lucide-user-check',
          shortcut: menuShortcut(SHORTCUTS.assignToMe),
          onClick: () => people.assign(me),
        },
      canShare.value && {
        label: __('Share…'),
        icon: 'lucide-share-2',
        onClick: share,
      },
    ],
    [menu.arrangeItem()],
  )
})
</script>
