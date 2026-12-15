<!-- A copy of @framework/ui's RecordCommentItem until CRM's frappe ships it: CommentItem whose author can edit or delete it from a ⋯ menu or a right-click. Emits `changed` after a save or a delete. -->
<template>
  <ActionContextMenu :groups="editing ? [] : groups" :title="__('Comment')">
    <CommentItem
      :comment="comment"
      :editable="editing"
      @save="save"
      @discard="editing = false"
    >
      <template v-if="isAuthor" #actions>
        <DropdownSheet
          :options="menuOptions(groups)"
          :title="__('Comment')"
          align="end"
        >
          <Button
            variant="ghost"
            icon="lucide-ellipsis"
            :label="__('Comment actions')"
            :loading="busy"
            data-comment-actions
          />
        </DropdownSheet>
      </template>
    </CommentItem>
  </ActionContextMenu>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import { createDialog } from '@/utils/dialogs'
import { CommentItem } from '@framework/ui/components/ActivityTimeline'
import { Button, call, toast } from 'frappe-ui'
import { computed, ref } from 'vue'
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { menuOptions } from '@/components/ContextMenu/actionMenu'

const props = defineProps({
  comment: { type: Object, required: true },
  /** The session user's id or email address, matched against the comment's author. */
  user: { type: String, required: true },
})

const emit = defineEmits(['changed'])

const editing = ref(false)
const busy = ref(false)

const isAuthor = computed(() => {
  const { pending, author } = props.comment
  if (pending || !props.user) return false
  return [author?.email, author?.name].includes(props.user)
})

const groups = computed(() =>
  isAuthor.value
    ? [
        {
          items: [
            {
              label: __('Edit'),
              icon: 'lucide-pencil',
              onClick: () => (editing.value = true),
            },
            {
              label: __('Delete'),
              icon: 'lucide-trash-2',
              theme: 'red',
              onClick: confirmDelete,
            },
          ],
        },
      ]
    : [],
)

async function save(content) {
  const saved = await run(
    'frappe.desk.form.utils.update_comment',
    { content },
    __('Could not save the comment'),
  )
  if (saved) editing.value = false
}

function confirmDelete() {
  createDialog({
    title: __('Delete comment?'),
    message: __(
      "This comment will be deleted for everyone. This can't be undone.",
    ),
    size: 'sm',
    actions: [
      {
        label: __('Delete'),
        theme: 'red',
        variant: 'solid',
        onClick: ({ close }) => {
          close()
          run(
            'frappe.client.delete',
            { doctype: 'Comment' },
            __('Could not delete the comment'),
          )
        },
      },
    ],
  })
}

async function run(method, args, failure) {
  busy.value = true
  try {
    await call(method, { name: props.comment.data.name, ...args })
    emit('changed')
    return true
  } catch (error) {
    toast.error(error?.messages?.[0] || failure)
    return false
  } finally {
    busy.value = false
  }
}
</script>
