<template>
  <FileUploadDialog
    v-if="show && (defaults.data || defaults.error)"
    v-model:open="show"
    :title="__('Attach files')"
    :attachTo="attachTo"
    :isPrivate="!defaults.data?.make_attachments_public"
    multiple
    :restrictions="restrictions"
    progressMode="inline"
    @committed="onCommitted"
  />
</template>

<script setup>
import { FileUploadDialog } from '@framework/ui/FileUpload'
import { useCall } from 'frappe-ui'
import { computed, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
})

// payload: UploadResult[] ({ file_url, file_name, is_private, name })
const emit = defineEmits(['committed'])

const show = defineModel({ type: Boolean })

// the dialog reads its options once, so it mounts only after these load
const defaults = useCall({
  url: '/api/v2/method/crm.api.record.ui.get_file_uploader_defaults',
  params: () => ({ doctype: props.doctype }),
  cacheKey: ['file_uploader_defaults', props.doctype],
  immediate: false,
})

watch(
  show,
  (open) => {
    if (open && !defaults.data) defaults.fetch()
  },
  { immediate: true },
)

const attachTo = computed(() => ({
  doctype: props.doctype,
  docname: props.docname,
}))

const restrictions = computed(() => {
  const data = defaults.data || {}
  return {
    allowed_file_types: (data.allowed_file_types || '')
      .split('\n')
      .map((extension) => extension.trim())
      .filter(Boolean)
      .map((extension) => `.${extension}`),
    // 0 means no limit
    max_file_size: data.max_file_size || null,
    max_number_of_files: data.max_number_of_files || null,
  }
})

function onCommitted(results) {
  if (results.length) emit('committed', results)
}
</script>
