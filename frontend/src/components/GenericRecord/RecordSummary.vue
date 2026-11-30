<template>
  <FileUploader :validateFile="validateIsImageFile" @success="setImage">
    <template #default="{ openFileSelector, error }">
      <div class="flex flex-col items-start justify-start gap-4 p-5">
        <div class="flex items-center gap-4">
          <div class="group relative h-15.5 w-15.5 shrink-0">
            <Avatar
              size="3xl"
              class="h-15.5 w-15.5"
              :label="title"
              :image="image"
            />
            <component
              :is="image ? Dropdown : 'div'"
              v-if="canChangeImage"
              v-bind="
                image
                  ? {
                      options: [
                        {
                          icon: 'lucide-upload',
                          label: __('Change Image'),
                          onClick: openFileSelector,
                        },
                        {
                          icon: 'lucide-trash-2',
                          label: __('Remove Image'),
                          onClick: () => setImage(null),
                        },
                      ],
                    }
                  : { onClick: openFileSelector }
              "
              class="!absolute bottom-0 left-0 right-0"
            >
              <div
                class="z-1 absolute bottom-0 left-0 right-0 flex h-14 cursor-pointer items-center justify-center rounded-b-full bg-black bg-opacity-40 pt-5 opacity-0 duration-300 ease-in-out group-hover:opacity-100"
                style="
                  -webkit-clip-path: inset(22px 0 0 0);
                  clip-path: inset(22px 0 0 0);
                "
              >
                <CameraIcon class="h-6 w-6 cursor-pointer text-white" />
              </div>
            </component>
          </div>
          <div class="flex flex-col gap-2 truncate">
            <Tooltip :text="title">
              <div class="truncate text-3xl-medium text-ink-gray-9">
                {{ title }}
              </div>
            </Tooltip>
            <div
              v-if="title !== name || isReadOnly"
              class="flex items-center gap-2"
            >
              <span
                v-if="title !== name"
                class="truncate text-base text-ink-gray-5"
              >
                {{ name }}
              </span>
              <Badge
                v-if="isReadOnly"
                :label="__('Read only')"
                theme="gray"
                variant="outline"
              />
            </div>
            <ErrorMessage :message="__(error)" />
          </div>
        </div>
        <div class="flex gap-1.5">
          <Button
            v-if="canDelete"
            :label="__('Delete')"
            theme="red"
            size="sm"
            iconLeft="lucide-trash-2"
            @click="emit('delete')"
          />
          <Button
            :tooltip="__('Copy link')"
            icon="lucide-link"
            @click="copyLink"
          />
        </div>
      </div>
    </template>
  </FileUploader>
</template>

<script setup>
import CameraIcon from '@/components/Icons/CameraIcon.vue'
import { validateIsImageFile } from '@/utils'
import {
  Avatar,
  Badge,
  Dropdown,
  ErrorMessage,
  FileUploader,
  Tooltip,
  toast,
} from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  meta: { type: Object, required: true },
  doc: { type: Object, required: true },
  title: { type: String, required: true },
  name: { type: String, required: true },
  isReadOnly: { type: Boolean, default: false },
  canDelete: { type: Boolean, default: false },
})

const emit = defineEmits(['setImage', 'delete'])

const image = computed(() =>
  props.meta.image_field ? props.doc[props.meta.image_field] : null,
)
const canChangeImage = computed(
  () => Boolean(props.meta.image_field) && !props.isReadOnly,
)

function setImage(file) {
  emit('setImage', file?.file_url || null)
}

async function copyLink() {
  await navigator.clipboard.writeText(window.location.href.split('#')[0])
  toast.success(__('Link copied'))
}
</script>
