<template>
  <div
    class="flex flex-1 flex-col px-4 pb-5 sm:mx-auto sm:w-full sm:max-w-3xl sm:px-5"
  >
    <!-- a phone's tab has no toolbar: it attaches from its quick actions -->
    <div v-if="isPhone && files.data?.length" class="pt-4">
      <AttachmentArea :attachments="files.data" @reload="files.reload()" />
    </div>
    <template v-else-if="files.data?.length">
      <div class="flex h-14 shrink-0 items-center justify-between">
        <span class="text-base-medium text-ink-gray-8">
          {{
            files.data.length === 1
              ? __('1 attachment')
              : __('{0} attachments', [files.data.length])
          }}
        </span>
        <Button
          v-if="canUpload"
          :label="__('Upload')"
          iconLeft="lucide-upload"
          @click="showFilesUploader = true"
        />
      </div>
      <AttachmentArea :attachments="files.data" @reload="files.reload()" />
    </template>
    <EmptyState v-else-if="!files.loading" v-bind="emptyState">
      <template v-if="canUpload && !isPhone" #actions>
        <Button
          :label="__('Upload')"
          iconLeft="lucide-upload"
          @click="showFilesUploader = true"
        />
      </template>
    </EmptyState>
  </div>
  <AttachFilesModal
    v-model="showFilesUploader"
    :doctype="doctype"
    :docname="docname"
    @committed="files.reload()"
  />
</template>

<script setup>
import AttachmentArea from '@/components/Activities/AttachmentArea.vue'
import AttachFilesModal from '@/components/Modals/AttachFilesModal.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import { isPhone } from '@/composables/phone'
import { createListResource } from 'frappe-ui'
import { ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  canUpload: { type: Boolean, default: false },
})

const showFilesUploader = ref(false)

const emptyState = {
  inline: true,
  name: __('Attachments'),
  title: __('No attachments yet'),
  description: __('Files attached to this record show up here.'),
  icon: 'lucide-paperclip',
}

const files = createListResource({
  doctype: 'File',
  cache: ['RecordAttachments', props.doctype, props.docname],
  fields: [
    'name',
    'file_name',
    'file_type',
    'file_url',
    'file_size',
    'is_private',
    'creation',
    'owner',
  ],
  filters: {
    attached_to_doctype: props.doctype,
    attached_to_name: props.docname,
  },
  orderBy: 'creation desc',
  pageLength: 100,
  auto: true,
})

defineExpose({ reload: () => files.reload() })
</script>
