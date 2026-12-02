<template>
  <Popover side="bottom" align="end" bare>
    <template #trigger>
      <div class="flex items-center">
        <component
          :is="assignees?.length == 1 ? 'Button' : 'div'"
          v-if="assignees?.length"
        >
          <MultipleAvatar :avatars="assignees" />
        </component>
        <Button v-else :label="__('Assign To')" />
      </div>
    </template>
    <template #default="{ open }">
      <AssignToBody
        v-model="assignees"
        :docname="docname"
        :doctype="doctype"
        :open="open"
        :onUpdate="saveAssignees"
      />
    </template>
  </Popover>
</template>
<script setup>
import MultipleAvatar from '@/components/MultipleAvatar.vue'
import AssignToBody from '@/components/AssignToBody.vue'
import { useDocument } from '@/data/document'
import { toast, Popover } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  doctype: { type: String, default: '' },
  docname: { type: String, default: '' },
})

const { document } = useDocument(props.doctype, props.docname)

const assignees = defineModel({ type: Array, default: () => [] })

// the assignment is on the server; the model changes before it is
const emit = defineEmits(['saved'])

const ownerField = computed(() => {
  if (props.doctype === 'CRM Lead') {
    return 'lead_owner'
  } else if (props.doctype === 'CRM Deal') {
    return 'deal_owner'
  } else {
    return null
  }
})

async function saveAssignees(
  addedAssignees,
  removedAssignees,
  addAssignees,
  removeAssignees,
) {
  const previousOwner = document.doc?.[ownerField.value] || ''

  if (removedAssignees.length) await removeAssignees.submit(removedAssignees)
  if (addedAssignees.length) await addAssignees.submit(addedAssignees)

  if (!ownerField.value) return emit('saved')

  // The server decides the owner and writes it without a realtime update.
  await document.reload()
  emit('saved')

  const newOwner = document.doc[ownerField.value] || ''
  if (newOwner === previousOwner) return

  const owner = ownerField.value.replace('_', ' ')

  if (!newOwner) {
    toast.info(
      __(
        'Since you removed {0} from the assignee, the {0} has also been removed.',
        [owner],
      ),
    )
    return
  }

  const assignee = assignees.value.find((a) => a.name === newOwner)
  toast.info(
    __('Since you added a new assignee, the {0} has been set to {1}.', [
      owner,
      assignee?.label || newOwner,
    ]),
  )
}
</script>
