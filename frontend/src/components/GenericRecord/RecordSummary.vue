<!-- Who this record is, at the top of the side panel: image tile (for a doctype with an
     image field), title, what it is, and the quick actions. Laid out as desk v2's identity block. -->
<template>
  <!-- a right-click on the block: its quick actions, then Arrange page; the image has its own -->
  <ActionContextMenu :groups="identityMenu">
    <div class="flex min-w-0 grow items-start gap-3 p-4">
      <FileUploader
        v-if="meta.image_field"
        :validateFile="validateIsImageFile"
        @success="setImage"
      >
        <template #default="{ openFileSelector }">
          <!-- the menu's trigger grows, so the tile's own box sets its size -->
          <div class="flex size-20 shrink-0">
            <ActionContextMenu :groups="getImageMenu(openFileSelector)">
              <Tooltip :text="imageLockText" :disabled="!imageLockText">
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
                    class="absolute inset-0 flex items-center justify-center gap-1 rounded-[10px] bg-black/50 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100"
                  >
                    <Button
                      variant="ghost"
                      class="!text-white hover:!bg-white/20 focus-visible:!bg-white/20"
                      icon="lucide-upload"
                      :tooltip="changeImageLabel"
                      @click="openFileSelector"
                    />
                    <Button
                      v-if="image"
                      variant="ghost"
                      class="!text-white hover:!bg-white/20 focus-visible:!bg-white/20"
                      icon="lucide-trash-2"
                      :tooltip="removeImageLabel"
                      @click="setImage(null)"
                    />
                  </div>
                  <!-- a fetched image changes on the record it comes from -->
                  <router-link
                    v-else-if="imageSourceRoute && !isImageLocked"
                    :to="imageSourceRoute"
                    class="absolute inset-0 grid place-items-center rounded-[10px] bg-black/50 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
                    :aria-label="imageLockText"
                  >
                    <span
                      class="lucide-arrow-up-right size-4 text-white"
                      aria-hidden="true"
                    />
                  </router-link>
                </div>
              </Tooltip>
            </ActionContextMenu>
          </div>
        </template>
      </FileUploader>
      <div
        class="flex min-w-0 flex-1 flex-col justify-between"
        :class="meta.image_field ? 'h-20' : 'gap-3'"
      >
        <div class="min-w-0">
          <Tooltip :text="title">
            <p
              class="w-fit max-w-full truncate text-lg font-semibold text-ink-gray-9"
            >
              {{ title }}
            </p>
          </Tooltip>
          <div class="mt-0.5 flex min-w-0 items-center gap-1.5">
            <p class="truncate text-sm text-ink-gray-5">{{ subtitleText }}</p>
            <Badge
              v-if="isReadOnly"
              :label="__('Read only')"
              theme="gray"
              variant="outline"
            />
          </div>
        </div>
        <!-- the Arrange page puts its own row here -->
        <slot name="actions">
          <RecordQuickActions
            :actions="actions"
            :getScriptProps="getScriptProps"
            @run="(key) => emit('run', key)"
          />
        </slot>
      </div>
    </div>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import {
  actionItem,
  groupsOf,
  useRecordMenu,
} from '@/components/ContextMenu/recordMenu'
import RecordQuickActions from '@/components/GenericRecord/RecordQuickActions.vue'
import { validateIsImageFile } from '@/utils'
import { getDoctypeNoun, getDoctypeRoute } from '@/utils/doctypeRoutes'
import {
  canChangeImage as getCanChangeImage,
  getImageSource,
} from '@/utils/recordPage'
import { Badge, FileUploader, Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  meta: { type: Object, required: true },
  doc: { type: Object, required: true },
  title: { type: String, required: true },
  /** The line under the title in place of what the record is, such as a record body's. */
  subtitle: { type: String, default: '' },
  isReadOnly: { type: Boolean, default: false },
  /** The image shows only, with no upload, remove or link to its source, as while the page is arranged. */
  isImageLocked: { type: Boolean, default: false },
  /** The quick actions, getPanelQuickActions's. */
  actions: { type: Array, required: true },
  /** The props a script's quick action component gets. */
  getScriptProps: { type: Function, default: null },
})

const emit = defineEmits(['setImage', 'run'])

const image = computed(() =>
  props.meta.image_field ? props.doc[props.meta.image_field] : null,
)
const canChangeImage = computed(() =>
  getCanChangeImage(props.meta, props.isReadOnly || props.isImageLocked),
)
const imageSource = computed(() => getImageSource(props.meta, props.doc))
// why the image takes no upload here, as desk v2 says it
const imageLockText = computed(() => {
  const source = imageSource.value
  if (!source || props.isReadOnly || props.isImageLocked) return ''
  return source.name
    ? __('This image comes from {0}, open it to change', [source.name])
    : __('This image is fetched from the record linked in {0}', [
        __(source.linkLabel),
      ])
})
const imageSourceRoute = computed(() => {
  const { doctype, name } = imageSource.value || {}
  return doctype && name ? getDoctypeRoute(doctype, name) : null
})
const initials = computed(() =>
  props.title
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join(''),
)
// what the record is, such as "Note", unless the page gives its own line; the
// record's ID stays in ⋯ (Copy record ID), not here
const subtitleText = computed(
  () => props.subtitle || getDoctypeNoun(props.meta.name),
)

const changeImageLabel = computed(() =>
  image.value ? __('Change image') : __('Upload image'),
)
const removeImageLabel = __('Remove image')

// the image's hover buttons; an image that takes no change keeps the browser's menu
function getImageMenu(openFileSelector) {
  if (!canChangeImage.value) return []
  return groupsOf([
    {
      label: changeImageLabel.value,
      icon: 'lucide-upload',
      onClick: openFileSelector,
    },
    image.value && {
      label: removeImageLabel,
      icon: 'lucide-trash-2',
      onClick: () => setImage(null),
    },
  ])
}

// the quick actions, Copy link apart, then Arrange page
const menu = useRecordMenu()
const identityMenu = computed(() => {
  if (!menu.isOn()) return []
  const items = props.actions.map((action) =>
    actionItem(action, () => emit('run', action.key)),
  )
  const isCopy = (index) => props.actions[index].key === 'copyLink'
  return groupsOf(
    items.filter((_, index) => !isCopy(index)),
    items.filter((_, index) => isCopy(index)),
    [menu.arrangeItem()],
  )
})

function setImage(file) {
  emit('setImage', file?.file_url || null)
}
</script>
