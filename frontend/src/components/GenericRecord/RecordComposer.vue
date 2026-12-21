<!--
  The composer band at the foot of Activity, Emails and Comments: the pill, or the open
  email or comment writer docked in its place. The email writer is
  @framework/ui's, docked through RecordEmailDock. A popped-out writer floats
  over the page until the record closes, on any tab.
-->
<template>
  <!-- hidden, not removed, so its height is known before Activity or Emails opens -->
  <div
    ref="band"
    class="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex max-h-[calc(100%-4.5rem)] flex-col"
    :class="{ invisible: !shown }"
    data-record-composer
    @keydown.esc.capture="onEscape"
  >
    <!-- docked, a tall writer scrolls inside the band rather than cover the tabs;
         in the feed's column a pill reaches 10px out so its avatar sits on the feed's icon line -->
    <div
      ref="lane"
      class="flex min-h-0 w-full flex-col px-5"
      :class="
        !fullWidth &&
        'mx-auto max-w-3xl [&_[data-composer-pill]]:-ml-2.5 [&_[data-email-pill]]:-ml-2.5'
      "
    >
      <RecordEmailDock
        v-if="canEmail"
        class="pointer-events-auto"
        :doctype="doctype"
        :name="doc.name"
      >
        <!-- the minimized email's pill keeps the comment button of CRM's pill -->
        <template v-if="canComment" #pill-actions>
          <Button
            iconLeft="lucide-message-square"
            size="sm"
            class="shrink-0"
            :label="__('Comment')"
            @click="open('comment')"
          />
        </template>
      </RecordEmailDock>
      <FloatingWindow
        v-model:mode="mode"
        :minimizable="false"
        :storageKey="`crm-composer-window-${user}`"
        class="group/composer pointer-events-auto bg-surface-elevation-2"
        :class="[!isCommentOpen && 'hidden', isDocked && 'min-h-0 shadow-md']"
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
              :label="sender.full_name || sender.email"
              :image="sender.user_image"
              size="md"
            />
            <span class="min-w-0 truncate text-base">
              <span class="font-medium text-ink-gray-8">
                {{ __('Comment') }}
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
        <CommentWriter
          ref="area"
          v-model="doc"
          :doctype="doctype"
          @sent="emit('sent')"
        />
      </FloatingWindow>
      <ComposerPill
        v-if="isPillShown"
        class="pointer-events-auto"
        :title="title"
        :canEmail="canEmail && !commentOnly"
        :canComment="canComment"
        :emailShortcut="emailShortcut"
        :draft="draft"
        :draftText="draftText"
        @open="open"
      />
    </div>
  </div>
</template>

<script setup>
import CommentWriter from '@/components/CommentWriter.vue'
import ComposerPill from '@/components/GenericRecord/ComposerPill.vue'
import { useCallPillBand } from '@/composables/callPill'
import { onRecordEmailSent, openRecordEmail } from '@/composables/recordEmail'
import { usersStore } from '@/stores/users'
import {
  closeEmail,
  emailDraftPreview,
  emailWriterState,
  hasEmailDraft,
  RecordEmailDock,
} from '@framework/ui/components/Composer'
import { useElementSize } from '@vueuse/core'
import { Avatar } from 'frappe-ui'
import { FloatingWindow } from 'frappe-ui/experimental'
import { computed, ref, useTemplateRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  title: { type: String, required: true },
  canEmail: { type: Boolean, default: false },
  /** On the Comments tab the pill adds a comment, not an email. */
  commentOnly: { type: Boolean, default: false },
  /** Beside Reply the pills offer Comment; the Inbox replies to customers only. */
  canComment: { type: Boolean, default: true },
  /** The key the pill's Reply tooltip names; the Inbox's own reply key there. */
  emailShortcut: { type: Object, default: undefined },
  /** The band spans its pane on the pane's own lane, as the Inbox's; else the feed's centered column. */
  fullWidth: { type: Boolean, default: false },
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
const isCommentOpen = computed(() => Boolean(area.value?.show))
const isEmailOpen = computed(
  () =>
    emailWriterState.open &&
    emailWriterState.doctype === props.doctype &&
    emailWriterState.name === doc.value.name,
)
// the docked email writer draws its own pill when minimized
const isEmailDocked = computed(
  () => isEmailOpen.value && !emailWriterState.floating,
)
const isCommentDocked = computed(() => isCommentOpen.value && isDocked.value)
const isPillShown = computed(
  () => !isEmailDocked.value && !isCommentDocked.value,
)
// the draft that waits behind the pill: the email's first, as before; a
// comment draft from the record page stays stored but out of a Comment-less pill
const draft = computed(() => {
  if (!isEmailOpen.value && hasEmailDraft(props.doctype, doc.value.name))
    return 'email'
  const hasCommentDraft = !isCommentOpen.value && area.value?.hasDraft
  return props.canComment && hasCommentDraft ? 'comment' : null
})
const draftText = computed(() =>
  draft.value === 'email'
    ? emailDraftPreview(props.doctype, doc.value.name)
    : area.value?.draftText || '',
)

// One writer docks at a time: a Dock button keeps the writer it docks, the other one goes.
watch(
  isEmailDocked,
  (docked) => docked && isCommentDocked.value && area.value.collapse(),
)
watch(
  isCommentDocked,
  (docked) => docked && isEmailDocked.value && closeEmail(),
)

const { height } = useElementSize(useTemplateRef('band'), undefined, {
  box: 'border-box',
})
watch(
  height,
  (pixels) => (inset.value = pixels ? Math.round(pixels) + INSET_GAP : 0),
  { immediate: true },
)

onRecordEmailSent(props.doctype, doc.value.name, () => emit('sent'))
// a minimized call's pill rises above the band where it reaches the corner
useCallPillBand(useTemplateRef('lane'), () => props.shown)

/** Opens the email or comment writer in place of the other's docked one; `to` sets an email's recipient. */
function open(kind, to) {
  if (kind === 'email') {
    if (isDocked.value) area.value.collapse()
    openRecordEmail(props.doctype, doc.value, to)
  } else {
    if (isEmailDocked.value) closeEmail()
    area.value.open()
  }
}

// Esc puts the docked writer away and gives the page its keys back; the draft
// stays behind the pill. An editor popup (mentions, emoji) closes first; the
// editor marks every Esc handled, so the check runs before it.
function onEscape(event) {
  if (document.querySelector('[data-editor-floating]')) return
  if (isCommentOpen.value) area.value.collapse()
  else if (isEmailOpen.value) closeEmail()
  else return
  event.preventDefault()
  document.activeElement?.blur()
}

defineExpose({
  open,
  // an email or a comment is being written: Esc does not leave the record
  isWriting: computed(() => isCommentOpen.value || isEmailOpen.value),
})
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
