<template>
  <div v-if="attachments.length">
    <div v-for="(attachment, i) in attachments" :key="attachment.name">
      <!-- a right-click on a file: Open, its two buttons -->
      <ActionContextMenu :groups="getFileMenu(attachment)">
        <div
          class="activity flex min-w-0 grow justify-between gap-2 hover:bg-surface-sidebar rounded-4 text-base p-2.5 cursor-pointer"
          @click="openFile(attachment)"
        >
          <div class="flex gap-2 truncate">
            <div
              class="size-11 bg-surface-base rounded-4 overflow-hidden flex-shrink-0 flex justify-center items-center"
              :class="{ border: !isImage(attachment.file_type) }"
            >
              <img
                v-if="isImage(attachment.file_type)"
                class="size-full object-cover"
                :src="attachment.file_url"
                :alt="attachment.file_name"
              />
              <component
                :is="fileIcon(attachment.file_type)"
                v-else
                class="size-4 text-ink-gray-7"
              />
            </div>
            <div class="flex flex-col justify-center gap-1 truncate">
              <div class="text-base text-ink-gray-8 truncate">
                {{ attachment.file_name }}
              </div>
              <div class="mb-1 text-sm text-ink-gray-5">
                {{ convertSize(attachment.file_size) }}
              </div>
            </div>
          </div>
          <div class="flex flex-col items-end gap-2 flex-shrink-0">
            <TimelineTimestamp :date="attachment.creation" />
            <div class="flex gap-1">
              <Button
                :tooltip="getPrivacyLabel(attachment)"
                class="!size-5"
                @click.stop="
                  togglePrivate(attachment.name, attachment.is_private)
                "
              >
                <template #icon>
                  <span
                    :class="
                      attachment.is_private ? 'lucide-lock' : 'lucide-unlock'
                    "
                    class="size-3 text-ink-gray-7"
                    aria-hidden="true"
                  />
                </template>
              </Button>
              <Button
                :tooltip="deleteLabel"
                class="!size-5"
                @click.stop="() => deleteAttachment(attachment.name)"
              >
                <template #icon>
                  <span
                    class="lucide-trash-2 size-3 text-ink-gray-7"
                    aria-hidden="true"
                  />
                </template>
              </Button>
            </div>
          </div>
        </div>
      </ActionContextMenu>
      <div
        v-if="i < attachments.length - 1"
        class="mx-2 h-px border-t border-outline-elevation-2"
      />
    </div>
  </div>
</template>
<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import FileAudioIcon from '@/components/Icons/FileAudioIcon.vue'
import FileTextIcon from '@/components/Icons/FileTextIcon.vue'
import FileVideoIcon from '@/components/Icons/FileVideoIcon.vue'
import { globalStore } from '@/stores/global'
import { call } from 'frappe-ui'
import TimelineTimestamp from '@/components/Activities/TimelineTimestamp.vue'
import { convertSize, isImage } from '@/utils'

defineProps({
  attachments: { type: Array, default: () => [] },
})

const emit = defineEmits(['reload'])

const { $dialog } = globalStore()

function openFile(attachment) {
  window.open(attachment.file_url, '_blank')
}

function togglePrivate(fileName, isPrivate) {
  let changeTo = isPrivate ? __('public') : __('private')
  let title = __('Make attachment {0}', [changeTo])
  let message = __('Are you sure you want to make this attachment {0}?', [
    changeTo,
  ])
  $dialog({
    title,
    message,
    actions: [
      {
        label: __('Make {0}', [changeTo]),
        variant: 'solid',
        onClick: async ({ close }) => {
          await call('frappe.client.set_value', {
            doctype: 'File',
            name: fileName,
            fieldname: {
              is_private: !isPrivate,
            },
          })
          emit('reload')
          close()
        },
      },
    ],
  })
}

function deleteAttachment(fileName) {
  $dialog({
    title: __('Delete Attachment'),
    message: __('Are you sure you want to delete this attachment?'),
    actions: [
      {
        label: __('Delete'),
        variant: 'solid',
        theme: 'red',
        onClick: async ({ close }) => {
          await call('frappe.client.delete', {
            doctype: 'File',
            name: fileName,
          })
          emit('reload')
          close()
        },
      },
    ],
  })
}

function fileIcon(type) {
  if (!type) return FileTextIcon
  let audioExtentions = ['wav', 'mp3', 'ogg', 'flac', 'aac']
  let videoExtentions = ['mp4', 'avi', 'mkv', 'flv', 'mov']
  if (audioExtentions.includes(type.toLowerCase())) {
    return FileAudioIcon
  } else if (videoExtentions.includes(type.toLowerCase())) {
    return FileVideoIcon
  }
  return FileTextIcon
}

const deleteLabel = __('Delete Attachment')

function getPrivacyLabel(attachment) {
  return attachment.is_private ? __('Make Public') : __('Make Private')
}

function getFileMenu(attachment) {
  return [
    {
      items: [
        {
          label: __('Open'),
          icon: 'lucide-arrow-up-right',
          onClick: () => openFile(attachment),
        },
        {
          label: getPrivacyLabel(attachment),
          icon: attachment.is_private ? 'lucide-unlock' : 'lucide-lock',
          onClick: () => togglePrivate(attachment.name, attachment.is_private),
        },
      ],
    },
    {
      items: [
        {
          label: deleteLabel,
          icon: 'lucide-trash-2',
          theme: 'red',
          onClick: () => deleteAttachment(attachment.name),
        },
      ],
    },
  ]
}
</script>
