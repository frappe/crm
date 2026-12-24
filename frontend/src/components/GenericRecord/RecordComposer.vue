<!--
  The composer band at the foot of Activity and Emails: the pill, or the open
  writer docked in its place. A popped-out writer floats over the page until
  the record closes, on any tab.
-->
<template>
  <div
    v-show="shown"
    ref="band"
    class="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex max-h-[calc(100%-4.5rem)] flex-col px-5"
    data-record-composer
  >
    <!-- docked, a tall writer scrolls inside the band rather than cover the tabs -->
    <div class="mx-auto flex min-h-0 w-full max-w-3xl flex-col">
      <FloatingWindow
        v-model:mode="mode"
        :minimizable="false"
        :storageKey="`crm-composer-window-${user}`"
        class="group/composer pointer-events-auto bg-surface-elevation-2"
        :class="[!writer && 'hidden', isDocked && 'min-h-0 shadow-md']"
        data-composer-window
      >
        <template #header="{ dock, float }">
          <!-- pointer only, as the resize edge of the old bar was -->
          <div
            v-if="isDocked"
            class="absolute left-1/2 top-0 z-10 flex h-3 w-24 -translate-x-1/2 cursor-ns-resize touch-none items-center justify-center opacity-0 transition-opacity hover:opacity-100 group-hover/composer:opacity-60 [@media(hover:none)]:opacity-60"
            :class="{ '!opacity-100': area?.resizing }"
            aria-hidden="true"
            @pointerdown="area.startResize"
            @pointermove="area.resize"
            @pointerup="area.stopResize"
            @pointercancel="area.stopResize"
          >
            <span class="h-1 w-10 rounded-full bg-surface-gray-4" />
          </div>
          <div class="flex items-center gap-2 px-4 pb-1.5 pt-3">
            <Avatar
              v-if="writer === 'comment'"
              :label="sender.full_name || sender.name"
              :image="sender.user_image"
              size="md"
            />
            <span
              v-else
              class="lucide-mail size-4 shrink-0 text-ink-gray-5"
              aria-hidden="true"
            />
            <span class="min-w-0 truncate text-base">
              <span class="font-medium text-ink-gray-8">
                {{ writer === 'email' ? __('Email') : __('Comment') }}
              </span>
              <span class="text-ink-gray-5"> · {{ title }}</span>
            </span>
            <div class="ml-auto flex shrink-0">
              <Button
                v-if="isDocked"
                icon="lucide-picture-in-picture-2"
                variant="ghost"
                :label="__('Pop out')"
                :tooltip="__('Pop out')"
                @click="float()"
              />
              <Button
                v-else
                icon="lucide-panel-bottom"
                variant="ghost"
                :label="__('Dock')"
                :tooltip="__('Dock')"
                @click="dock()"
              />
              <Button
                icon="lucide-minimize-2"
                variant="ghost"
                :label="__('Minimize')"
                :tooltip="__('Minimize')"
                @click="area.collapse()"
              />
            </div>
          </div>
        </template>
        <CommunicationArea
          ref="area"
          v-model="doc"
          v-model:reload="sent"
          :doctype="doctype"
          :canEmail="canEmail"
          :bar="false"
        />
      </FloatingWindow>
      <ComposerPill
        v-if="!writer || !isDocked"
        class="pointer-events-auto"
        :title="title"
        :canEmail="canEmail"
        :draft="area?.draft"
        :draftText="area?.draftText"
        :writer="writer"
        @open="open"
      />
    </div>
  </div>
</template>

<script setup>
import CommunicationArea from '@/components/CommunicationArea.vue'
import ComposerPill from '@/components/GenericRecord/ComposerPill.vue'
import { usersStore } from '@/stores/users'
import { useElementSize } from '@vueuse/core'
import { Avatar } from 'frappe-ui'
import { FloatingWindow } from 'frappe-ui/experimental'
import { computed, ref, useTemplateRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  title: { type: String, required: true },
  canEmail: { type: Boolean, default: false },
  /** The band shows on the tabs that hold the feed. */
  shown: { type: Boolean, default: false },
})

const emit = defineEmits(['sent'])

const doc = defineModel('doc', { type: Object, required: true })
// what the feed keeps clear at its foot: the band, its bottom-3 offset and a gap
const inset = defineModel('inset', { type: Number, default: 0 })
const INSET_GAP = 24

const { getUser } = usersStore()
const user = getUser().name
const sender = computed(() => getUser())
const area = useTemplateRef('area')
// FloatingWindow keeps the mode (and the floating rectangle) per user
const mode = ref('docked')
const isDocked = computed(() => mode.value === 'docked')
const writer = computed(() => {
  if (area.value?.show) return 'email'
  return area.value?.showComment ? 'comment' : null
})

const { height } = useElementSize(useTemplateRef('band'), undefined, {
  box: 'border-box',
})
watch(
  () => (props.shown ? height.value : 0),
  (pixels) => (inset.value = pixels ? Math.round(pixels) + INSET_GAP : 0),
  { immediate: true },
)

const sent = ref(false)
watch(sent, (value) => {
  if (!value) return
  sent.value = false
  emit('sent')
})

/** Opens the email or comment writer, docked or floating as the user left it; `to` sets an email's recipient. */
function open(kind, to) {
  if (kind === 'email') area.value.openEmailBox(to)
  else area.value.openCommentBox()
}

defineExpose({ open })
</script>

<style>
/* the email editor gets the comment editor's floor */
[data-composer-window] [data-resizable-editor] {
  min-height: 7rem;
}

/* floating, the editor fills the window and its toolbar pins to the foot */
[data-composer-window][data-state='floating'] :has([data-resizable-editor]) {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

[data-composer-window][data-state='floating'] [data-resizable-editor] {
  flex: 1 1 auto;
  height: auto !important;
  max-height: none;
}
</style>
