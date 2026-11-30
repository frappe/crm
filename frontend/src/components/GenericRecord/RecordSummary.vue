<!-- Who this record is, at the top of the side panel: image tile, title, what it is,
     and the quick actions. Laid out as desk v2's identity block. -->
<template>
  <div class="flex items-start gap-3 p-4">
    <FileUploader :validateFile="validateIsImageFile" @success="setImage">
      <template #default="{ openFileSelector }">
        <div class="group relative size-20 shrink-0">
          <div
            class="size-20 overflow-hidden rounded-[10px] bg-surface-gray-1 ring-1 ring-outline-gray-2"
          >
            <img
              v-if="image"
              :src="image"
              :alt="title"
              class="size-full object-cover"
            />
            <div
              v-else
              class="grid size-full select-none place-items-center text-3xl-medium uppercase text-ink-gray-4"
            >
              {{ initials }}
            </div>
          </div>
          <div
            v-if="canChangeImage"
            class="absolute inset-0 flex items-center justify-center gap-1 rounded-[10px] bg-black/40 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100"
          >
            <Button
              variant="ghost"
              class="text-ink-white hover:bg-white/20"
              icon="lucide-upload"
              :tooltip="image ? __('Change image') : __('Upload image')"
              @click="openFileSelector"
            />
            <Button
              v-if="image"
              variant="ghost"
              class="text-ink-white hover:bg-white/20"
              icon="lucide-trash-2"
              :tooltip="__('Remove image')"
              @click="setImage(null)"
            />
          </div>
        </div>
      </template>
    </FileUploader>
    <div class="flex h-20 min-w-0 flex-1 flex-col justify-between">
      <div class="min-w-0">
        <Tooltip :text="title">
          <p class="truncate text-lg font-semibold text-ink-gray-9">
            {{ title }}
          </p>
        </Tooltip>
        <div class="mt-0.5 flex min-w-0 items-center gap-1.5">
          <p class="truncate text-sm text-ink-gray-5">{{ subtitle }}</p>
          <Badge
            v-if="isReadOnly"
            :label="__('Read only')"
            theme="gray"
            variant="outline"
          />
        </div>
      </div>
      <div class="flex items-center gap-1">
        <Button
          v-if="!isReadOnly"
          variant="subtle"
          icon="lucide-paperclip"
          :tooltip="__('Attach a file')"
          @click="emit('attach')"
        />
        <Button
          variant="subtle"
          icon="lucide-link"
          :tooltip="__('Copy link')"
          @click="copyLink"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { validateIsImageFile } from '@/utils'
import { Badge, FileUploader, Tooltip, toast } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  meta: { type: Object, required: true },
  doc: { type: Object, required: true },
  title: { type: String, required: true },
  name: { type: String, required: true },
  isReadOnly: { type: Boolean, default: false },
})

const emit = defineEmits(['setImage', 'attach'])

const image = computed(() =>
  props.meta.image_field ? props.doc[props.meta.image_field] : null,
)
const canChangeImage = computed(
  () => Boolean(props.meta.image_field) && !props.isReadOnly,
)
const initials = computed(() =>
  props.title
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join(''),
)
// what the record is, and its name when the title is another field
const subtitle = computed(() =>
  props.title === props.name
    ? __(props.meta.name)
    : `${__(props.meta.name)} · ${props.name}`,
)

function setImage(file) {
  emit('setImage', file?.file_url || null)
}

async function copyLink() {
  await navigator.clipboard.writeText(window.location.href.split('#')[0])
  toast.success(__('Link copied'))
}
</script>
