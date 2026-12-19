<template>
  <FileUploader
    file-types="image/*"
    @success="(file) => (image = file.file_url)"
  >
    <template #default="{ openFileSelector, uploading, progress }">
      <Dropdown :options="getMenu(openFileSelector)">
        <Button
          variant="ghost"
          :label="uploading ? __('Uploading {0}%', [progress]) : __('Change')"
          :tooltip="hint"
          :aria-label="ariaLabel"
        >
          <template #prefix>
            <Avatar shape="square" :size="size" :image="image" :label="name" />
          </template>
        </Button>
      </Dropdown>
    </template>
  </FileUploader>
</template>

<script setup>
import { getNextOption } from './website'
import { Avatar, Button, Dropdown, FileUploader } from 'frappe-ui'

// The website piece's logo or favicon: another one from the site, an upload, or none.
const props = defineProps({
  name: { type: String, default: '' },
  options: { type: Array, default: () => [] },
  size: { type: String, default: 'sm' },
  hint: { type: String, default: '' },
  anotherLabel: { type: String, required: true },
  ariaLabel: { type: String, required: true },
})
const image = defineModel({ type: String, default: '' })

function getMenu(openFileSelector) {
  const others = props.options.filter((option) => option !== image.value)
  return [
    others.length && {
      label: props.anotherLabel,
      icon: 'lucide-refresh-cw',
      onClick: () => (image.value = getNextOption(props.options, image.value)),
    },
    {
      label: __('Upload an image'),
      icon: 'lucide-upload',
      onClick: openFileSelector,
    },
    image.value && {
      label: __('Remove'),
      icon: 'lucide-x',
      onClick: () => (image.value = ''),
    },
  ].filter(Boolean)
}
</script>
