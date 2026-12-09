<template>
  <div class="flex flex-1 flex-col px-4 pb-5 sm:px-0">
    <!-- Upload is the tab's action, at the end of the tab bar; the rows start
         where a timeline's first row does -->
    <AttachmentArea
      v-if="files.data?.length"
      class="pt-4 sm:pt-5"
      :attachments="files.data"
      @reload="files.reload()"
    />
    <EmptyState v-else-if="!files.loading" v-bind="emptyState">
      <template v-if="action" #actions>
        <Button
          variant="outline"
          :label="__(action.label)"
          iconLeft="lucide-plus"
          @click="emit('runAction', action)"
        />
      </template>
    </EmptyState>
  </div>
</template>

<script setup>
import AttachmentArea from '@/components/Activities/AttachmentArea.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import { Button, createListResource } from 'frappe-ui'

const props = defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  /** The tab's action, Upload, which its empty state offers. */
  action: { type: Object, default: null },
})

const emit = defineEmits(['runAction'])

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
