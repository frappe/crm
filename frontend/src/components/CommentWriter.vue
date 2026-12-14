<!-- A record's comment writer: the draft per record and user, its attachments and a resizable editor; the host opens it and draws its frame. -->
<template>
  <div
    v-show="isOpen"
    ref="panel"
    @keydown.ctrl.enter.capture.stop="submit"
    @keydown.meta.enter.capture.stop="submit"
  >
    <CommentBox
      ref="editor"
      v-model:content="content"
      v-model="doc"
      v-model:attachments="attachments"
      :submitButtonProps="{
        variant: 'solid',
        onClick: submit,
        disabled: isEmpty,
      }"
      :discardButtonProps="{ onClick: discard }"
      :editable="isOpen"
      :height="clampedEditorHeight"
      :compact="compact"
      :doctype="doctype"
      :placeholder="__('@John, can you please check this?')"
    />
  </div>
</template>

<script setup>
import CommentBox from '@/components/CommentBox.vue'
import { isContentEmpty } from '@/utils'
import { usersStore } from '@/stores/users'
import { useStorage, useWindowSize } from '@vueuse/core'
import { useTelemetry } from '@framework/ui/telemetry'
import { call, toast } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The editor's tight layout, for a writer in a small window. */
  compact: { type: Boolean, default: true },
})

const doc = defineModel({ type: Object, default: () => ({}) })

const emit = defineEmits(['sent'])

const { getUser } = usersStore()
const { capture } = useTelemetry()

const MIN_EDITOR_HEIGHT = 112
const MAX_EDITOR_HEIGHT_RATIO = 0.6

const isOpen = ref(false)
const draftKey = `${getUser().email}-${props.doctype}-${doc.value.name}`
const content = useStorage(`commentBoxContent-${draftKey}`, '')
const attachments = useStorage(
  `commentAttachments-${draftKey}`,
  [],
  localStorage,
  {
    serializer: {
      read: (value) => (value ? JSON.parse(value) : []),
      write: (value) => JSON.stringify(value),
    },
  },
)
const editor = ref(null)
const panel = ref(null)
const isEmpty = computed(() => isContentEmpty(content.value))

const editorHeight = useStorage('communicationEditorHeight', 0)
const { height: windowHeight } = useWindowSize()
const resizing = ref(false)
let dragStart = null

const clampedEditorHeight = computed(
  () => editorHeight.value && clampEditorHeight(editorHeight.value),
)

function clampEditorHeight(height) {
  const max = windowHeight.value * MAX_EDITOR_HEIGHT_RATIO
  return Math.round(Math.min(Math.max(height, MIN_EDITOR_HEIGHT), max))
}

function startResize(event) {
  const box = panel.value?.querySelector('[data-resizable-editor]')
  if (!box) return
  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  dragStart = { y: event.clientY, height: box.offsetHeight }
  resizing.value = true
}

function resize(event) {
  if (!dragStart) return
  editorHeight.value = clampEditorHeight(
    dragStart.height + dragStart.y - event.clientY,
  )
}

function stopResize() {
  dragStart = null
  resizing.value = false
}

watch(isOpen, (value) => {
  if (value) editor.value.editor.commands.focus()
})

async function discard() {
  await Promise.all(
    attachments.value.map((file) =>
      call('frappe.client.delete', { doctype: 'File', name: file.name }).catch(
        (error) => console.warn(`Failed to delete file ${file.name}:`, error),
      ),
    ),
  )
  attachments.value = []
  isOpen.value = false
  content.value = ''
}

async function submit() {
  if (isEmpty.value) return
  isOpen.value = false
  const sending = call('crm.api.activity.add_comment', {
    reference_doctype: props.doctype,
    reference_name: doc.value.name,
    content: content.value,
    attachments: attachments.value.map((file) => file.name),
  })
  toast.promise(sending, {
    loading: __('Sending comment...'),
    success: __('Comment sent'),
    error: (e) => e?.messages?.[0] || __('Failed to send comment!'),
  })
  try {
    await sending
  } catch {
    return
  }
  if (attachments.value.length) capture('comment_attachments_added')
  content.value = ''
  attachments.value = []
  emit('sent')
  capture('comment_sent', { doctype: props.doctype })
}

// The draft's first line of its own, as a minimized writer shows it
const draftText = computed(() => {
  if (isEmpty.value) return ''
  // DOMParser loads no images and runs no scripts
  const body = new DOMParser().parseFromString(content.value, 'text/html').body
  const blocks = body.children.length ? [...body.children] : [body]
  return blocks.map((el) => el.textContent.trim()).find(Boolean) || ''
})

defineExpose({
  show: isOpen,
  open: () => (isOpen.value = true),
  collapse: () => (isOpen.value = false),
  hasDraft: computed(() => !isEmpty.value),
  draftText,
  startResize,
  resize,
  stopResize,
  resizing,
})
</script>
