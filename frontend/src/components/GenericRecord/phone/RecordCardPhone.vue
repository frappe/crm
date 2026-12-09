<!-- Who the record is, at the top of a phone record page: image, title and name. A tap on the image changes it. -->
<template>
  <div class="flex items-center gap-3 px-4 py-4">
    <FileUploader
      v-if="canChangeImage"
      :validateFile="validateIsImageFile"
      @success="(file) => emit('setImage', file?.file_url || null)"
    >
      <template #default="{ openFileSelector }">
        <DropdownSheet
          :options="getImageOptions(openFileSelector)"
          :title="__('Image')"
        >
          <button
            type="button"
            class="relative shrink-0 rounded-full"
            :aria-label="image ? __('Change image') : __('Upload image')"
          >
            <Avatar size="3xl" class="size-14" :image="image" :label="title" />
            <span
              class="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border border-outline-gray-2 bg-surface-base text-ink-gray-7 shadow-sm"
            >
              <span class="lucide-camera size-3.5" aria-hidden="true" />
            </span>
          </button>
        </DropdownSheet>
      </template>
    </FileUploader>
    <Avatar
      v-else
      size="3xl"
      class="size-14 shrink-0"
      :image="image"
      :label="title"
    />
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <div class="line-clamp-2 text-xl font-semibold leading-6 text-ink-gray-9">
        {{ title }}
      </div>
      <div class="flex min-w-0 items-center gap-2">
        <span class="truncate text-sm text-ink-gray-5">{{ subtitleText }}</span>
        <Badge
          v-if="isReadOnly"
          :label="__('Read only')"
          theme="gray"
          variant="outline"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import { validateIsImageFile } from '@/utils'
import { canChangeImage as getCanChangeImage } from '@/utils/recordPage'
import { Avatar, Badge, FileUploader } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  meta: { type: Object, required: true },
  doc: { type: Object, required: true },
  title: { type: String, required: true },
  /** The line under the title in place of what the record is, such as a record body's. */
  subtitle: { type: String, default: '' },
  name: { type: String, required: true },
  isReadOnly: { type: Boolean, default: false },
})

const emit = defineEmits(['setImage'])

const image = computed(() =>
  props.meta.image_field ? props.doc[props.meta.image_field] : null,
)
const canChangeImage = computed(() =>
  getCanChangeImage(props.meta, props.isReadOnly),
)
// what the record is, and its name when the title is another field, unless
// the page gives its own line
const subtitleText = computed(
  () =>
    props.subtitle ||
    (props.title === props.name
      ? __(props.meta.name)
      : `${__(props.meta.name)} · ${props.name}`),
)

function getImageOptions(openFileSelector) {
  return [
    {
      label: image.value ? __('Change image') : __('Upload image'),
      icon: 'lucide-upload',
      onClick: () => openFileSelector(),
    },
    image.value && {
      label: __('Remove image'),
      icon: 'lucide-trash-2',
      theme: 'red',
      onClick: () => emit('setImage', null),
    },
  ].filter(Boolean)
}
</script>
