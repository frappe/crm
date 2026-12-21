<template>
  <!-- the first invite's remove button sits 8px in from the corner, like a pulled ghost button -->
  <div class="pt-0.5">
    <TransitionGroup
      tag="div"
      :enter-active-class="RISE_IN"
      :enter-from-class="RISE_FROM"
    >
      <div
        v-for="(invite, index) in draft"
        :key="invite.email"
        class="fill-part -mx-2 flex h-10 items-center gap-2 rounded-4 ps-2"
      >
        <Avatar size="sm" :label="nameOf(invite.email)" />
        <span class="min-w-0 flex-1 truncate text-base text-ink-gray-8">
          {{ invite.email }}
        </span>
        <Badge v-if="invite.sent" theme="amber" :label="__('Pending')" />
        <!-- a sent invite keeps its role; cancel it and invite again to change it -->
        <span
          v-if="invite.sent"
          class="w-36 shrink-0 truncate px-2 text-base text-ink-gray-6"
        >
          {{ __(invite.role) }}
        </span>
        <Select
          v-else
          v-model="invite.role"
          class="w-36 shrink-0"
          variant="ghost"
          :options="roleOptions"
          :aria-label="__('Role for {0}', [invite.email])"
        />
        <Button
          variant="ghost"
          icon="lucide-x"
          :tooltip="invite.sent ? __('Cancel invite') : __('Remove')"
          :aria-label="
            invite.sent
              ? __('Cancel invite for {0}', [invite.email])
              : __('Remove {0}', [invite.email])
          "
          @click="draft.splice(index, 1)"
        />
      </div>
    </TransitionGroup>

    <div
      class="-me-2 flex items-center gap-2"
      :class="draft.length ? 'mt-2' : 'mt-3'"
    >
      <TextInput
        v-model="text"
        class="min-w-0 flex-1"
        :placeholder="__('Add an email, press Enter')"
        :aria-label="__('Add an email')"
        @keydown="onKey"
        @blur="addTyped(false)"
      />
      <Button
        variant="ghost"
        icon="lucide-info"
        :tooltip="__('Sales users see their own leads. Managers see all.')"
        :aria-label="__('About roles')"
      />
    </div>
    <p v-if="error" class="mt-1.5 text-p-sm text-ink-red-4" role="alert">
      {{ error }}
    </p>

    <TeamUpload
      v-if="uploading"
      :listed="draft.map((invite) => invite.email)"
      @add="addPeople"
      @close="uploading = false"
    />

    <PieceActions class="mt-5">
      <Button
        variant="solid"
        :label="saveLabel"
        :loading="saving"
        :disabled="!canSave"
        @click="save"
      />
      <Button
        v-if="!uploading"
        variant="ghost"
        :label="__('Upload a list of people')"
        :disabled="saving"
        @click="uploading = true"
      />
      <Button
        v-if="isChange"
        variant="ghost"
        :label="__('Keep it as it was')"
        :disabled="saving"
        @click="setup.cancelChange()"
      />
      <Button
        v-else
        variant="ghost"
        :label="__('Just me for now')"
        :disabled="saving"
        @click="setup.skipPiece('team', __('Just me for now'))"
      />
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import TeamUpload from './TeamUpload.vue'
import { getInviteChanges, nameOf, parseEmails, ROLES, toRole } from './team'
import {
  Avatar,
  Badge,
  Button,
  Select,
  TextInput,
  call,
  toast,
} from 'frappe-ui'
import { computed, inject, onBeforeUnmount, reactive, ref, watch } from 'vue'

const RISE_IN =
  'transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none'
const RISE_FROM = 'translate-y-2 opacity-0'

const setup = inject('flowSetup')
const { state, setupPreview } = setup
const isChange = Boolean(state.open?.change)
const roleOptions = ROLES.map((role) => ({ label: __(role), value: role }))

// the pending invites, as the server has them
const sent = (setup.status.data?.invitations ?? []).map((row) => ({
  name: row.name,
  email: row.email,
  role: row.role,
  sent: true,
}))
const draft = reactive(sent.map((invite) => ({ ...invite })))
const text = ref('')
const error = ref('')
const uploading = ref(state.open?.path === 'upload')
const saving = ref(false)
let saved = false

const members = new Set(
  (setup.status.data?.users ?? []).map((user) => user.name.toLowerCase()),
)
const changes = computed(() => getInviteChanges(draft, sent))
const saveLabel = computed(() => {
  const count = changes.value.sendCount
  if (count) {
    return count === 1 ? __('Send 1 invite') : __('Send {0} invites', [count])
  }
  return isChange || changes.value.toCancel.length
    ? __('Save changes')
    : __('Continue')
})
const canSave = computed(() => {
  const { sendCount, toCancel } = changes.value
  if (sendCount || toCancel.length) return true
  return !isChange && draft.length > 0
})

watch(
  draft,
  () => {
    setupPreview.invites = draft.map(({ email, role }) => ({ email, role }))
  },
  { immediate: true },
)

/* Flow filled the piece from what the user typed: {invites: [{email, role}]}. */
watch(
  () => state.open?.prefill,
  (prefill) => {
    if (!prefill?.invites) return
    addPeople(
      prefill.invites.map((invite) => ({
        email: String(invite.email || '').toLowerCase(),
        role: toRole(invite.role),
      })),
    )
  },
  { immediate: true },
)
watch(
  () => state.open?.path,
  (path) => path === 'upload' && (uploading.value = true),
)

function onKey(event) {
  if (!['Enter', ',', ' '].includes(event.key)) return
  if (event.key !== 'Enter' && !text.value.includes('@')) return
  event.preventDefault()
  addTyped(event.key === 'Enter')
}

/* The typed text's emails join the list; on Enter, text with none says so. */
function addTyped(strict) {
  const emails = parseEmails(text.value)
  if (!emails.length) {
    if (strict && text.value.trim()) error.value = __('Enter a valid email')
    return
  }
  addPeople(emails.map((email) => ({ email, role: ROLES[0] })))
  text.value = ''
}

function addPeople(people) {
  error.value = ''
  const already = []
  for (const person of people) {
    if (!person.email) continue
    if (members.has(person.email)) already.push(person.email)
    else if (!draft.some((invite) => invite.email === person.email)) {
      // a sent invite taken off and added back is the same invite
      const pending = sent.find((invite) => invite.email === person.email)
      draft.push(pending ? { ...pending } : { ...person, sent: false })
    }
  }
  if (already.length) showMembers(already)
}

function showMembers(emails) {
  error.value = __('Already in your CRM: {0}', [emails.join(', ')])
}

async function save() {
  if (saving.value) return
  saving.value = true
  const { toSend, toCancel } = changes.value
  try {
    let invited = []
    let already = []
    for (const [role, emails] of Object.entries(toSend)) {
      const result = await call('crm.api.team.invite_by_email', {
        emails: emails.join(','),
        role,
      })
      invited = invited.concat(result?.to_invite ?? [])
      already = already.concat(result?.existing_members ?? [])
    }
    for (const invite of toCancel) {
      await call('frappe.client.delete', {
        doctype: 'CRM Invitation',
        name: invite.name,
      })
    }
    if (already.length) dropMembers(already)
    if (already.length && !invited.length && !toCancel.length) return
    saved = true
    // Owners opens next and lists the people invited now
    await setup.status.reload()
    await setup.finishPiece('team', {
      line: getLine(invited, toCancel, already),
      applying:
        invited.length || toCancel.length
          ? __('Inviting your team')
          : undefined,
    })
  } catch (failure) {
    showError(failure)
  } finally {
    saving.value = false
  }
}

/* invite_by_email skips people who already have a user: they leave the list. */
function dropMembers(emails) {
  for (const email of emails) {
    members.add(email)
    const index = draft.findIndex((invite) => invite.email === email)
    if (index > -1) draft.splice(index, 1)
  }
  showMembers(emails)
}

function getLine(invited, cancelled, already) {
  const parts = []
  if (invited.length) {
    const names = invited.map(nameOf).join(', ')
    parts.push(
      invited.length === 1
        ? __('1 invite sent · {0}', [names])
        : __('{0} invites sent · {1}', [invited.length, names]),
    )
  }
  if (cancelled.length) {
    parts.push(
      cancelled.length === 1
        ? __('1 invite cancelled')
        : __('{0} invites cancelled', [cancelled.length]),
    )
  }
  if (already.length) {
    parts.push(__('{0} already in your CRM', [already.length]))
  }
  if (parts.length) return parts.join(' · ')
  return draft.length === 1
    ? __('1 invite pending')
    : __('{0} invites pending', [draft.length])
}

function showError(failure) {
  if (failure?.exc_type === 'OutgoingEmailError') {
    error.value = __(
      'Invites go out by email, and no email account can send yet. Set one up in Settings › Email accounts.',
    )
    return
  }
  toast.error(failure?.messages?.[0] || __('Could not send the invites'))
}

// left without saving: the preview shows the team as it is
onBeforeUnmount(() => {
  if (!saved)
    setupPreview.invites = sent.map(({ email, role }) => ({ email, role }))
})
</script>
