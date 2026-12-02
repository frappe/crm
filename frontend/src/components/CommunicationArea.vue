<template>
  <div
    v-if="bar"
    class="relative flex justify-between gap-3 border-t px-4 py-2.5"
  >
    <div
      v-if="showEmailBox || showCommentBox"
      class="group absolute inset-x-0 -top-1 z-10 flex h-2 cursor-row-resize touch-none items-center"
      @pointerdown="startResize"
      @pointermove="resize"
      @pointerup="stopResize"
      @pointercancel="stopResize"
    >
      <div
        class="h-0.5 w-full bg-surface-gray-4 opacity-0 transition-opacity group-hover:opacity-100"
        :class="{ 'opacity-100': resizing }"
      />
    </div>
    <div class="flex gap-1.5">
      <Button
        v-if="canEmail"
        variant="ghost"
        :class="[
          showEmailBox ? '!bg-surface-gray-4 hover:!bg-surface-gray-3' : '',
        ]"
        :label="__('Reply')"
        :iconLeft="Email2Icon"
        @click="toggleEmailBox()"
      />
      <Button
        variant="ghost"
        :label="__('Comment')"
        :class="[
          showCommentBox ? '!bg-surface-gray-4 hover:!bg-surface-gray-3' : '',
        ]"
        :iconLeft="CommentIcon"
        @click="toggleCommentBox()"
      />
    </div>
  </div>
  <div
    v-show="showEmailBox"
    ref="emailPanel"
    @keydown.ctrl.enter.capture.stop="submitEmail"
    @keydown.meta.enter.capture.stop="submitEmail"
  >
    <EmailEditor
      ref="newEmailEditor"
      v-model:content="newEmail"
      v-model="doc"
      v-model:attachments="attachments"
      :submitButtonProps="{
        variant: 'solid',
        onClick: submitEmail,
        disabled: emailEmpty,
      }"
      :scheduleSend="scheduleEmail"
      :discardButtonProps="{
        onClick: async () => {
          await deleteAttachedFiles()
          showEmailBox = false
          newEmailEditor.subject = subject
          newEmailEditor.toEmails = doc.email ? [doc.email] : []
          newEmailEditor.ccEmails = []
          newEmailEditor.bccEmails = []
          newEmailEditor.cc = false
          newEmailEditor.bcc = false
          newEmailEditor.inReplyTo = ''
          newEmail = ''
        },
      }"
      :editable="showEmailBox"
      :height="clampedEditorHeight"
      :compact="!bar"
      :doctype="doctype"
      :subject="subject"
      :placeholder="
        __('Hi John, \n\nCan you please provide more details on this...')
      "
    />
  </div>
  <div
    v-show="showCommentBox"
    ref="commentPanel"
    @keydown.ctrl.enter.capture.stop="submitComment"
    @keydown.meta.enter.capture.stop="submitComment"
  >
    <CommentBox
      ref="newCommentEditor"
      v-model:content="newComment"
      v-model="doc"
      v-model:attachments="attachments"
      :submitButtonProps="{
        variant: 'solid',
        onClick: submitComment,
        disabled: commentEmpty,
      }"
      :discardButtonProps="{
        onClick: async () => {
          await deleteAttachedFiles()
          showCommentBox = false
          newComment = ''
        },
      }"
      :editable="showCommentBox"
      :height="clampedEditorHeight"
      :compact="!bar"
      :doctype="doctype"
      :placeholder="__('@John, can you please check this?')"
    />
  </div>
</template>

<script setup>
import EmailEditor from '@/components/EmailEditor.vue'
import CommentBox from '@/components/CommentBox.vue'
import CommentIcon from '@/components/Icons/CommentIcon.vue'
import Email2Icon from '@/components/Icons/Email2Icon.vue'
import { isContentEmpty, htmlToText } from '@/utils'
import { createDialog } from '@/utils/dialogs'
import {
  getEmailSubject,
  loadUserEmailSubjects,
} from '@/composables/emailSubject'
import { usersStore } from '@/stores/users'
import { useStorage, useWindowSize } from '@vueuse/core'
import { useTelemetry } from '@framework/ui/telemetry'
import { call, createResource, toast } from 'frappe-ui'
import { ref, watch, computed } from 'vue'

const props = defineProps({
  doctype: { type: String, default: 'CRM Lead' },
  canEmail: { type: Boolean, default: true },
  /** The Reply / Comment switch row with its resize edge; a host that opens the boxes itself leaves it out. */
  bar: { type: Boolean, default: true },
})

const doc = defineModel({ type: Object, default: () => ({}) })
const reload = defineModel('reload', { type: Boolean })

const emit = defineEmits(['scroll'])

const { getUser } = usersStore()
const { capture } = useTelemetry()

const showEmailBox = ref(false)
const showCommentBox = ref(false)
const newEmail = useStorage(
  `emailBoxContent-${getUser().email}-${props.doctype}-${doc.value.name}`,
  '',
)
// A restored draft already carries its signature; this flag (persisted with the
// draft) stops setSignature from prepending another one on every reopen/reload.
const signatureAdded = useStorage(
  `emailSignatureAdded-${getUser().email}-${props.doctype}-${doc.value.name}`,
  false,
)
const newComment = useStorage(
  `commentBoxContent-${getUser().email}-${props.doctype}-${doc.value.name}`,
  '',
)
const newEmailEditor = ref(null)
const newCommentEditor = ref(null)

const MIN_EDITOR_HEIGHT = 112
const MAX_EDITOR_HEIGHT_RATIO = 0.6

const emailPanel = ref(null)
const commentPanel = ref(null)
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
  const panel = showEmailBox.value ? emailPanel.value : commentPanel.value
  const editor = panel?.querySelector('[data-resizable-editor]')
  if (!editor) return
  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  dragStart = { y: event.clientY, height: editor.offsetHeight }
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

const attachments = useStorage(
  `attachments-${getUser().email}-${props.doctype}-${doc.value.name}`,
  [],
  localStorage,
  {
    serializer: {
      read: (v) => (v ? JSON.parse(v) : []),
      write: (v) => JSON.stringify(v),
    },
  },
)

loadUserEmailSubjects()

const subject = computed(() => getEmailSubject(props.doctype, doc.value))

// Subject format may load after mount; update it unless the user already typed one
watch(subject, (value, oldValue) => {
  const editor = newEmailEditor.value
  if (editor && editor.subject === oldValue) editor.subject = value
})

const signature = createResource({
  url: 'crm.api.get_user_signature',
  cache: 'user-email-signature',
  auto: true,
})

function setSignature(editor) {
  if (!signature.data || signatureAdded.value) return
  const sig = signature.data.replace(/\n/g, '<br>')
  let emailContent = editor.getHTML()
  emailContent = emailContent.startsWith('<p></p>')
    ? emailContent.slice(7)
    : emailContent
  editor.commands.setContent(sig + emailContent)
  editor.commands.focus('start')
  signatureAdded.value = true
}

// Clearing the draft (send / discard) resets the guard so the next fresh
// compose gets its signature again.
watch(newEmail, (value) => {
  if (!value) signatureAdded.value = false
})

watch(
  () => showEmailBox.value,
  (value) => {
    if (value) {
      let editor = newEmailEditor.value.editor
      editor.commands.focus()
      setSignature(editor)
    }
  },
)

watch(
  () => showCommentBox.value,
  (value) => {
    if (value) {
      newCommentEditor.value.editor.commands.focus()
    }
  },
)

const commentEmpty = computed(() => isContentEmpty(newComment.value))

const emailEmpty = computed(
  () =>
    isContentEmpty(newEmail.value) || !newEmailEditor.value?.toEmails?.length,
)

const emailBlocked = computed(
  () => emailEmpty.value || newEmailEditor.value?.sendBlocked,
)

async function sendMail(sendAfter = null) {
  let fromEmail = newEmailEditor.value.fromEmail || getUser().email
  let recipients = newEmailEditor.value.toEmails
  let subject = newEmailEditor.value.subject
  let cc = newEmailEditor.value.ccEmails || []
  let bcc = newEmailEditor.value.bccEmails || []

  if (attachments.value.length) {
    capture('email_attachments_added')
  }
  await call('frappe.core.doctype.communication.email.make', {
    recipients: recipients.join(', '),
    attachments: attachments.value.map((x) => x.name),
    cc: cc.join(', '),
    bcc: bcc.join(', '),
    subject: subject,
    content: newEmail.value,
    doctype: props.doctype,
    name: doc.value.name,
    send_email: 1,
    sender: fromEmail,
    sender_full_name: getUser()?.full_name || undefined,
    send_after: sendAfter || undefined,
    in_reply_to: newEmailEditor.value.inReplyTo || undefined,
  })
}

async function sendComment() {
  let _attachments = attachments.value.length
    ? attachments.value.map((x) => x.name)
    : []

  let comment = await call('crm.api.comment.add_comment', {
    reference_doctype: props.doctype,
    reference_name: doc.value.name,
    content: newComment.value,
    attachments: _attachments,
  })

  if (comment && attachments.value.length) {
    capture('comment_attachments_added')
  }
}

async function deleteAttachedFiles() {
  if (!attachments.value || attachments.value.length === 0) return

  const deletePromises = attachments.value.map(async (file) => {
    try {
      await call('frappe.client.delete', {
        doctype: 'File',
        name: file.name,
      })
    } catch (error) {
      console.warn(`Failed to delete file ${file.name}:`, error)
    }
  })

  await Promise.all(deletePromises)

  attachments.value = []
}

async function submitEmail() {
  if (emailBlocked.value) return
  showEmailBox.value = false
  // toast.promise returns the toast id (not the promise), so await the send
  // itself — otherwise the reload below fires before the email is committed and
  // the new email is missing from the refetched list.
  const sending = sendMail()
  toast.promise(sending, {
    loading: __('Sending email...'),
    success: __('Email sent'),
    error: (e) => e?.messages?.[0] || __('Failed to send email!'),
  })
  if (await afterSend(sending))
    capture('email_sent', { doctype: props.doctype })
}

function scheduleEmail(sendAfter, label, confirmed) {
  if (emailBlocked.value) return
  if (confirmed) return confirmSchedule(sendAfter, label)
  createDialog({
    title: __('Schedule email?'),
    message: __('It will be sent on {0}.', [label]),
    actions: [
      {
        label: __('Schedule'),
        variant: 'solid',
        onClick: ({ close }) => {
          close()
          confirmSchedule(sendAfter, label)
        },
      },
    ],
  })
}

async function confirmSchedule(sendAfter, label) {
  showEmailBox.value = false
  const scheduling = sendMail(sendAfter)
  toast.promise(scheduling, {
    loading: __('Scheduling email...'),
    success: __('Email scheduled for {0}', [label]),
    error: (e) => e?.messages?.[0] || __('Failed to schedule email!'),
  })
  if (await afterSend(scheduling)) {
    capture('email_scheduled', { doctype: props.doctype })
  }
}

// Clears the draft and refreshes the timeline once the email is saved
async function afterSend(sending) {
  try {
    await sending
  } catch {
    return false
  }
  newEmail.value = ''
  newEmailEditor.value.inReplyTo = ''
  attachments.value = []
  reload.value = true
  emit('scroll')
  return true
}

async function submitComment() {
  if (commentEmpty.value) return
  showCommentBox.value = false
  const sending = sendComment()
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
  newComment.value = ''
  attachments.value = []
  reload.value = true
  emit('scroll')
  capture('comment_sent', { doctype: props.doctype })
}

function toggleEmailBox() {
  if (showCommentBox.value) {
    showCommentBox.value = false
  }
  showEmailBox.value = !showEmailBox.value
}

function toggleCommentBox() {
  if (showEmailBox.value) {
    showEmailBox.value = false
  }
  showCommentBox.value = !showCommentBox.value
}

// Callable from outside (e.g. the command palette); setting the exposed ref
// from a parent doesn't write through to .value, so open via a method.
function openCommentBox() {
  if (showEmailBox.value) showEmailBox.value = false
  showCommentBox.value = true
}

// `to`, when given, replaces the recipients, as when a contact's email opens it
function openEmailBox(to) {
  if (showCommentBox.value) showCommentBox.value = false
  showEmailBox.value = true
  if (typeof to === 'string' && to) newEmailEditor.value.toEmails = [to]
}

// A composer holding only the signature counts as empty
const hasEmailText = computed(() => {
  const text = (html) => htmlToText(html || '').replace(/\s+/g, '')
  const content = text(newEmail.value)
  return !!content && content !== text(signature.data)
})
const hasDraft = computed(
  () => !!attachments.value.length || hasEmailText.value,
)

// The writer an unsent draft waits in: 'email', 'comment' or null
const draft = computed(() => {
  if (hasEmailText.value) return 'email'
  return commentEmpty.value ? null : 'comment'
})

// The draft's first line of its own, signature left out, as a minimized writer shows it
const draftText = computed(() => {
  if (!draft.value) return ''
  const html = draft.value === 'email' ? newEmail.value : newComment.value
  // DOMParser loads no images and runs no scripts
  const body = new DOMParser().parseFromString(html || '', 'text/html').body
  body.querySelectorAll('.signature').forEach((el) => el.remove())
  const blocks = body.children.length ? [...body.children] : [body]
  return blocks.map((el) => el.textContent.trim()).find(Boolean) || ''
})

// Hides the open box; its draft stays
function collapse() {
  showEmailBox.value = false
  showCommentBox.value = false
}

// Puts a cancelled scheduled email back in the composer
function restoreDraft(draft) {
  const split = (emails) =>
    emails
      ? emails
          .split(',')
          .map((e) => e.trim())
          .filter(Boolean)
      : []
  const editor = newEmailEditor.value
  // The draft already carries its signature
  signatureAdded.value = true
  editor.subject = draft.subject
  editor.inReplyTo = draft.in_reply_to || ''
  editor.toEmails = split(draft.recipients)
  editor.ccEmails = split(draft.cc)
  editor.bccEmails = split(draft.bcc)
  editor.cc = !!editor.ccEmails.length
  editor.bcc = !!editor.bccEmails.length
  editor.replyAddresses = [draft.sender?.match(/<(.+)>/)?.[1] || draft.sender]
  attachments.value = draft.attachments
  newEmail.value = draft.content
  openEmailBox()
}

defineExpose({
  show: showEmailBox,
  showComment: showCommentBox,
  editor: newEmailEditor,
  openCommentBox,
  openEmailBox,
  collapse,
  hasDraft,
  draft,
  draftText,
  restoreDraft,
  startResize,
  resize,
  stopResize,
  resizing,
})
</script>
