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
        class="pointer-events-auto border border-outline-gray-2"
        :class="[!writer && 'hidden', isDocked && 'min-h-0 shadow-lg']"
        data-composer-window
      >
        <template #header="{ dock, float }">
          <!-- pointer only, as the resize edge of the old bar was -->
          <div
            v-if="isDocked"
            class="absolute left-1/2 top-0 z-10 flex h-3 w-24 -translate-x-1/2 cursor-ns-resize touch-none items-center justify-center opacity-60 hover:opacity-100"
            :class="{ 'opacity-100': area?.resizing }"
            aria-hidden="true"
            @pointerdown="area.startResize"
            @pointermove="area.resize"
            @pointerup="area.stopResize"
            @pointercancel="area.stopResize"
          >
            <span class="h-1 w-10 rounded-full bg-surface-gray-4" />
          </div>
          <div class="flex items-center gap-2 px-4 pt-3">
            <span
              class="size-4 shrink-0 text-ink-gray-5"
              :class="
                writer === 'email' ? 'lucide-mail' : 'lucide-message-square'
              "
              aria-hidden="true"
            />
            <span class="truncate text-base font-medium text-ink-gray-8">
              {{ writer === 'email' ? __('Email') : __('Comment') }} ·
              {{ title }}
            </span>
            <div class="ml-auto flex shrink-0">
              <Button
                v-if="isDocked"
                icon="lucide-maximize-2"
                variant="ghost"
                :label="__('Pop out')"
                :tooltip="__('Pop out')"
                @click="float()"
              />
              <Button
                v-else
                icon="lucide-minimize-2"
                variant="ghost"
                :label="__('Dock')"
                :tooltip="__('Dock')"
                @click="dock()"
              />
              <Button
                icon="lucide-chevrons-down-up"
                variant="ghost"
                :label="__('Collapse')"
                :tooltip="__('Collapse')"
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

const user = usersStore().getUser().name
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

/** Opens the email or comment writer, docked or floating as the user left it. */
function open(kind) {
  if (kind === 'email') area.value.openEmailBox()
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
