<template>
  <div class="flex flex-col px-4 pb-5 sm:px-10">
    <div class="flex h-8 items-center justify-between pb-4 pt-8 max-sm:hidden">
      <div class="text-2xl-semibold text-ink-gray-8">
        {{ __('Attachments') }}
      </div>
      <Button
        v-if="canUpload"
        variant="solid"
        :label="__('Upload Attachment')"
        iconLeft="lucide-plus"
        @click="showFilesUploader = true"
      />
    </div>
    <div class="pt-4">
      <AttachmentArea
        v-if="files.data?.length"
        :attachments="files.data"
        @reload="files.reload()"
      />
      <EmptyState v-else-if="!files.loading" :name="__('Attachments')" />
    </div>
  </div>
  <FilesUploader
    v-model="showFilesUploader"
    :doctype="doctype"
    :docname="docname"
    @after="files.reload()"
  />
</template>

<script setup>
import AttachmentArea from '@/components/Activities/AttachmentArea.vue'
import FilesUploader from '@/components/FilesUploader/FilesUploader.vue'
import { createListResource } from 'frappe-ui'
import { ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  canUpload: { type: Boolean, default: false },
})

const showFilesUploader = ref(false)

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
