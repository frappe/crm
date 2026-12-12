<template>
  <Editor
    ref="textEditor"
    v-model="content"
    :extensions="extensions"
    :placeholder="placeholder"
    :editable="editable"
    :upload-function="
      (file) => uploadEmailImage(file, doctype, modelValue.name)
    "
  >
    <div class="relative w-full">
      <!-- compact, every field row is one 32px line, 4px apart -->
      <div class="flex flex-col" :class="compact ? 'gap-1 pb-2' : 'gap-3'">
        <div
          v-if="compact ? from.length > 1 : from.length"
          class="mx-4 flex items-center gap-2"
          :class="compact ? 'min-h-8' : 'h-10 border-t pt-2.5'"
        >
          <span :class="labelClass">{{
            compact ? __('From') : `${__('FROM')}:`
          }}</span>
          <!-- a compact writer picks the account from a menu of names and addresses -->
          <Dropdown v-if="compact" :options="fromMenu" align="start">
            <Button
              variant="ghost"
              iconRight="lucide-chevron-down"
              class="min-w-0"
              :aria-label="__('From: {0}', [fromEmail])"
            >
              <span class="flex min-w-0 gap-1">
                <span class="truncate text-ink-gray-8">{{
                  fromAccount?.account
                }}</span>
                <span class="truncate text-ink-gray-5"
                  >&lt;{{ fromEmail }}&gt;</span
                >
              </span>
            </Button>
          </Dropdown>
          <FormControl
            v-else
            v-model="fromEmail"
            type="select"
            variant="ghost"
            class="w-full"
            :placeholder="__('')"
            :options="from"
          />
        </div>
        <div
          class="mx-4 flex gap-2"
          :class="
            compact
              ? 'min-h-8 items-start'
              : ['items-center', !from.length && 'border-t pt-2.5']
          "
        >
          <span :class="[labelClass, !compact && 'mr-2']">{{
            compact ? __('To') : `${__('TO')}:`
          }}</span>
          <EmailMultiSelect
            v-model="toEmails"
            class="flex-1"
            :class="{ 'py-0.5': compact }"
            :inputClass="compact ? '!bg-transparent' : ''"
            variant="ghost"
            :validate="validateEmail"
            :fetchContacts="true"
            :error-message="
              (value) => __('{0} is an invalid email address', [value])
            "
          />
          <div class="flex gap-1.5" :class="{ 'py-0.5': compact }">
            <Button
              :label="compact ? __('Cc') : __('CC')"
              variant="ghost"
              :class="[
                cc
                  ? '!bg-surface-gray-4 hover:bg-surface-gray-3'
                  : '!text-ink-gray-4',
              ]"
              @click="toggleCC()"
            />
            <Button
              :label="compact ? __('Bcc') : __('BCC')"
              variant="ghost"
              :class="[
                bcc
                  ? '!bg-surface-gray-4 hover:bg-surface-gray-3'
                  : '!text-ink-gray-4',
              ]"
              @click="toggleBCC()"
            />
          </div>
        </div>
        <div
          v-if="cc"
          class="mx-4 flex gap-2"
          :class="compact ? 'min-h-8 items-start' : 'items-center'"
        >
          <span :class="labelClass">{{
            compact ? __('Cc') : `${__('CC')}:`
          }}</span>
          <EmailMultiSelect
            ref="ccInput"
            v-model="ccEmails"
            class="flex-1"
            :class="{ 'py-0.5': compact }"
            :inputClass="compact ? '!bg-transparent' : ''"
            variant="ghost"
            :fetchContacts="true"
            :validate="validateEmail"
            :error-message="
              (value) => __('{0} is an invalid email address', [value])
            "
          />
        </div>
        <div
          v-if="bcc"
          class="mx-4 flex gap-2"
          :class="compact ? 'min-h-8 items-start' : 'items-center'"
        >
          <span :class="labelClass">{{
            compact ? __('Bcc') : `${__('BCC')}:`
          }}</span>
          <EmailMultiSelect
            ref="bccInput"
            v-model="bccEmails"
            class="flex-1"
            :class="{ 'py-0.5': compact }"
            :inputClass="compact ? '!bg-transparent' : ''"
            variant="ghost"
            :fetchContacts="true"
            :validate="validateEmail"
            :error-message="
              (value) => __('{0} is an invalid email address', [value])
            "
          />
        </div>
        <div
          class="mx-4 flex items-center gap-2"
          :class="compact ? 'min-h-8' : 'pb-2.5'"
        >
          <span :class="labelClass">{{
            compact ? __('Subject') : `${__('SUBJECT')}:`
          }}</span>
          <input
            v-model="subject"
            class="flex-1 border-none text-ink-gray-9 text-base bg-surface-base hover:bg-surface-base focus:border-none focus:!shadow-none focus-visible:!ring-0"
            :class="{ '!h-8 !bg-transparent !py-0 !pl-1.5 !pr-2': compact }"
          />
        </div>
      </div>
      <EditorContent
        data-resizable-editor
        :class="[
          'prose-sm max-w-none [&_p.reply-to-content]:hidden',
          editable && 'mx-4 overflow-y-auto border-t py-3',
          editable && compact && 'border-outline-gray-2',
          editable && !height && 'max-h-[35vh]',
        ]"
        :style="editable && height ? { height: `${height}px` } : null"
      />
      <EditorTableMenu />
      <div v-if="editable" class="flex flex-col gap-2">
        <div
          v-if="unsubscribedEmails.length"
          role="status"
          class="mx-4 flex items-center gap-2 rounded-6 bg-surface-gray-2 px-3 py-2 text-sm text-ink-gray-7"
        >
          <span
            class="lucide-info size-4 shrink-0 text-ink-amber-5"
            aria-hidden="true"
          />
          {{
            __(
              "{0} unsubscribed from emails for this record, so they won't receive this email.",
              [unsubscribedEmails.join(', ')],
            )
          }}
        </div>
        <div class="flex flex-wrap gap-2 px-4">
          <AttachmentItem
            v-for="a in attachments"
            :key="a.file_url"
            :label="a.file_name"
          >
            <template #suffix>
              <span
                class="lucide-x h-3.5"
                aria-hidden="true"
                @click.stop="removeAttachment(a)"
              />
            </template>
          </AttachmentItem>
        </div>
        <div
          class="flex justify-between gap-2 overflow-hidden max-sm:flex-col"
          :class="compact ? 'px-2.5 pb-3' : 'border-t px-4 py-2.5'"
        >
          <div class="flex gap-1 items-center overflow-x-auto">
            <Button
              :tooltip="__('Insert Email Template')"
              variant="ghost"
              :icon="EmailTemplateIcon"
              @click="showEmailTemplateSelectorModal = true"
            />
            <FileUploader
              :doctype="doctype"
              :docname="modelValue.name"
              private
              @success="(f) => attachments.push(f)"
            >
              <template #default="{ openFileSelector }">
                <Button
                  :tooltip="__('Attach a File')"
                  :icon="AttachmentIcon"
                  variant="ghost"
                  @click="openFileSelector()"
                />
              </template>
            </FileUploader>
            <TextToolsToggle v-if="compact" v-model="showTextTools" />
            <EditorFixedMenu
              v-if="!compact || showTextTools"
              :items="fullToolbar"
            />
            <IconPicker
              v-model="emoji"
              @update:modelValue="() => appendEmoji()"
            >
              <Button
                :tooltip="__('Insert Emoji')"
                :icon="SmileIcon"
                variant="ghost"
              />
            </IconPicker>
          </div>
          <div class="mt-2 flex items-center justify-end space-x-2 sm:mt-0">
            <slot name="actions" />
            <Button v-bind="discardButtonProps || {}" :label="__('Discard')" />
            <div class="flex">
              <Button
                variant="solid"
                v-bind="submitButtonProps || {}"
                :class="{ 'rounded-r-none': scheduleSend }"
                :disabled="submitButtonProps?.disabled || sendBlocked"
                :label="
                  isPhone
                    ? __('Send')
                    : `${__('Send')} (${submitShortcutLabel})`
                "
              />
              <ScheduleSendButton
                v-if="scheduleSend"
                :disabled="submitButtonProps?.disabled || sendBlocked"
                @schedule="scheduleSend"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  </Editor>
  <EmailTemplateSelectorModal
    v-model="showEmailTemplateSelectorModal"
    :doctype="doctype"
    @apply="applyEmailTemplate"
  />
</template>

<script setup>
import IconPicker from '@/components/IconPicker.vue'
import ScheduleSendButton from '@/components/ScheduleSendButton.vue'
import SmileIcon from '@/components/Icons/SmileIcon.vue'
import EmailTemplateIcon from '@/components/Icons/EmailTemplateIcon.vue'
import AttachmentIcon from '@/components/Icons/AttachmentIcon.vue'
import AttachmentItem from '@/components/AttachmentItem.vue'
import TextToolsToggle from '@/components/TextToolsToggle.vue'
import EmailMultiSelect from '@/components/Controls/EmailMultiSelect.vue'
import EmailTemplateSelectorModal from '@/components/Modals/EmailTemplateSelectorModal.vue'
import {
  buildEditorExtensions,
  fullToolbar,
  uploadEmailImage,
} from '@/components/editor/config'
import { Dropdown, FileUploader, call, FormControl } from 'frappe-ui'
import {
  Editor,
  EditorContent,
  EditorFixedMenu,
  EditorTableMenu,
} from 'frappe-ui/editor'
import { useTelemetry } from '@framework/ui/telemetry'
import { useDocument } from '@/data/document'
import { validateEmail, submitShortcutLabel } from '@/utils'
import { isPhone } from '@/composables/phone'
import Paragraph from '@tiptap/extension-paragraph'
import { ref, computed, nextTick, inject, watch } from 'vue'

const props = defineProps({
  placeholder: { type: String, default: null },
  editable: { type: Boolean, default: true },
  doctype: { type: String, default: 'CRM Lead' },
  subject: { type: String, default: __('Email From Lead') },
  editorProps: { type: Object, default: () => ({}) },
  submitButtonProps: { type: Object, default: () => ({}) },
  discardButtonProps: { type: Object, default: () => ({}) },
  // (sendAfter, label, confirmed) => void; shows the schedule-send menu next to Send
  scheduleSend: { type: Function, default: null },
  height: { type: Number, default: 0 },
  /** A writer in a card: no rules, sentence-case labels, and the formatting buttons behind Text tools. */
  compact: { type: Boolean, default: false },
})

const CustomParagraph = Paragraph.extend({
  addAttributes() {
    return {
      class: {
        default: null,
        renderHTML: (attributes) => {
          if (!attributes.class) {
            return {}
          }
          return {
            class: `${attributes.class}`,
          }
        },
      },
    }
  },
})

const modelValue = defineModel({ type: Object })
const attachments = defineModel('attachments', {
  type: Array,
  default: () => [],
})
const content = defineModel('content', { type: String, default: '' })

const { capture } = useTelemetry()
const { user: sessionUser } = inject('session')
const { document: user } = useDocument('User', sessionUser)

const textEditor = ref(null)
const cc = ref(false)
const bcc = ref(false)
const emoji = ref('')
const showTextTools = ref(false)
// a compact writer's labels share one lane, as desk v2's do
const labelClass = computed(() =>
  props.compact
    ? 'w-16 shrink-0 text-base leading-8 text-ink-gray-5'
    : 'text-xs text-ink-gray-4',
)

const subject = ref(props.subject)
const fromEmail = ref('')
const toEmails = ref(modelValue.value.email ? [modelValue.value.email] : [])
const ccEmails = ref([])
const bccEmails = ref([])
// Communication this email replies to; Frappe threads the email on its message_id
const inReplyTo = ref('')
const ccInput = ref(null)
const bccInput = ref(null)

const extensions = buildEditorExtensions({
  starterKit: { paragraph: false },
  extra: [CustomParagraph],
})

const from = computed(() => {
  if (!user.doc || !user.doc.user_emails?.length) return []
  // accounts without outgoing can't send; the backend would fall back to the default account
  let emails = user.doc.user_emails
    .filter((e) => e.enable_outgoing)
    .map((e) => {
      return {
        label: e.email_account + ' <' + e.email_id + '>',
        value: e.email_id,
        account: e.email_account,
      }
    })

  if (emails.length == 1 && emails[0].email_id === sessionUser) return []

  return emails
})

const fromAccount = computed(() =>
  from.value.find((option) => option.value === fromEmail.value),
)
const fromMenu = computed(() =>
  from.value.map((option) => ({
    label: option.account,
    description: option.value,
    selected: option.value === fromEmail.value,
    onClick: () => (fromEmail.value = option.value),
  })),
)

const replyAddresses = ref([])

watch(
  [from, replyAddresses],
  ([fromOptions, addresses]) => {
    let match = addresses.find((a) => fromOptions.some((f) => f.value === a))
    if (match) {
      fromEmail.value = match
      replyAddresses.value = []
    } else if (!fromOptions.find((f) => f.value === fromEmail.value)) {
      fromEmail.value = fromOptions.length ? fromOptions[0].value : ''
    }
  },
  { immediate: true },
)

const editor = computed(() => textEditor.value?.editor)

const unsubscribedEmails = ref([])
const checkingRecipients = ref(false)
const sendBlocked = computed(
  () => checkingRecipients.value || !!unsubscribedEmails.value.length,
)

const allRecipients = computed(() => [
  ...new Set([...toEmails.value, ...ccEmails.value, ...bccEmails.value]),
])

watch(
  [allRecipients, () => modelValue.value.name],
  async ([emails, name], _, onCleanup) => {
    let stale = false
    onCleanup(() => (stale = true))
    if (!emails.length || !name) {
      unsubscribedEmails.value = []
      checkingRecipients.value = false
      return
    }
    checkingRecipients.value = true
    // Fail open: frappe drops unsubscribed recipients on its own, so a failed
    // check should not stop every email from being sent.
    const unsubscribed = await call('crm.api.get_unsubscribed_emails', {
      emails,
      doctype: props.doctype,
      name,
    }).catch(() => [])
    if (stale) return
    unsubscribedEmails.value = unsubscribed
    checkingRecipients.value = false
  },
  { immediate: true },
)

watch(unsubscribedEmails, (emails) => {
  if (emails.some((e) => ccEmails.value.includes(e))) cc.value = true
  if (emails.some((e) => bccEmails.value.includes(e))) bcc.value = true
})

function removeAttachment(attachment) {
  attachments.value = attachments.value.filter((a) => a !== attachment)
}

const showEmailTemplateSelectorModal = ref(false)

async function applyEmailTemplate(template) {
  let doc = modelValue.value

  let data = await call(
    'frappe.email.doctype.email_template.email_template.get_email_template',
    {
      template_name: template.name,
      // fields are the template context, so nesting doc lets {{ doc.field }} work too
      doc: { ...doc, doc },
    },
  )

  if (data.subject) {
    subject.value = data.subject
  }

  if (data.message) {
    content.value = data.message
  }

  // Attach any files that were uploaded to the template itself (via the
  // standard attachment sidebar on the Email Template record), so a
  // template can carry its own PDFs/attachments without re-uploading them
  // by hand every time it's used.
  call('crm.api.doc.get_email_template_attachments', {
    template_name: template.name,
  }).then((files) => {
    const alreadyAttached = new Set(attachments.value.map((a) => a.file_url))
    for (const file of files || []) {
      if (!alreadyAttached.has(file.file_url)) {
        attachments.value.push(file)
      }
    }
  })

  showEmailTemplateSelectorModal.value = false
  capture('email_template_applied', { doctype: props.doctype })
}

function appendEmoji() {
  editor.value.commands.insertContent(emoji.value)
  editor.value.commands.focus()
  emoji.value = ''
  capture('emoji_inserted_in_email', { emoji: emoji.value })
}

// Callable from outside (e.g. the command palette); setting the exposed ref
// from a parent doesn't write through to .value, so open via a method.
function openTemplateSelector() {
  showEmailTemplateSelectorModal.value = true
}

function toggleCC() {
  cc.value = !cc.value
  if (cc.value) nextTick(() => ccInput.value.setFocus())
}

function toggleBCC() {
  bcc.value = !bcc.value
  if (bcc.value) nextTick(() => bccInput.value.setFocus())
}

defineExpose({
  editor,
  showEmailTemplateSelectorModal,
  openTemplateSelector,
  subject,
  cc,
  bcc,
  fromEmail,
  replyAddresses,
  toEmails,
  ccEmails,
  bccEmails,
  inReplyTo,
  sendBlocked,
})
</script>
