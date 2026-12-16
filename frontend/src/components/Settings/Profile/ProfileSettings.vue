<template>
  <SettingsLayoutBase
    v-if="user.doc"
    :title="__('Profile')"
    :description="__('Manage your profile & login information.')"
  >
    <template #content>
      <div class="flex items-center justify-between gap-2 pt-1.5 pb-8">
        <FileUploader
          :validateFile="validateIsImageFile"
          @success="(file) => updateImage(file.file_url)"
        >
          <template #default="{ openFileSelector, error: _error, uploading }">
            <div class="flex items-center justify-center gap-2">
              <div class="group relative !size-14">
                <Avatar
                  class="!size-14"
                  :image="user.doc.user_image"
                  :label="fullName"
                />
                <div
                  class="absolute -bottom-0.5 -right-0.5 flex rounded-full bg-surface-elevation-2 p-0.5"
                >
                  <AvailabilityDot class="!size-3" />
                </div>
                <Tooltip
                  :hoverDelay="0"
                  side="bottom"
                  :text="profileTooltipText"
                >
                  <div
                    class="z-1 absolute top-0 left-0 flex h-9 cursor-pointer items-center justify-center rounded-full !size-14"
                    @click.stop="openFileSelector"
                  />
                  <div
                    v-if="user.doc.user_image"
                    class="z-1 size-4 absolute -top-1 -right-1 flex cursor-pointer items-center justify-center rounded-full bg-surface-base opacity-0 duration-300 ease-in-out group-hover:opacity-100 hover:bg-surface-gray-2 outline outline-black-overlay-50"
                    @click.stop="updateImage()"
                    @mouseenter="isHoveringRemove = true"
                    @mouseleave="isHoveringRemove = false"
                  >
                    <span
                      class="lucide-x size-3.5 cursor-pointer text-ink-gray-4"
                      aria-hidden="true"
                    />
                  </div>
                </Tooltip>
                <div
                  v-if="uploading"
                  class="w-full h-full top-0 left-0 absolute bg-black bg-opacity-20 rounded-full flex items-center justify-center"
                >
                  <LoadingIndicator class="size-4" />
                </div>
              </div>
              <div class="flex flex-col gap-1 max-sm:min-w-0">
                <div class="flex flex-col gap-1">
                  <div v-if="!editName" class="flex items-center gap-1">
                    <span
                      class="text-lg sm:text-2xl !font-semibold text-ink-gray-8"
                    >
                      {{ fullName }}
                    </span>
                    <Button
                      class="!px-1 !h-5"
                      variant="ghost"
                      @click="editFullName"
                    >
                      <EditIcon class="size-3.5" />
                    </Button>
                  </div>
                  <div v-else class="flex items-center gap-1">
                    <TextInput
                      ref="fullNameRef"
                      v-model="fullName"
                      @keydown.enter="save"
                      @keydown.esc.stop="editName = false"
                    />
                    <Button
                      variant="outline"
                      icon="lucide-check"
                      @click="save"
                    />
                  </div>
                  <span class="text-p-sm text-ink-gray-6 max-sm:break-all">
                    {{ user.doc.email }}
                  </span>
                </div>
                <ErrorMessage :message="__(_error)" />
              </div>
            </div>
          </template>
        </FileUploader>
      </div>
      <div>
        <div class="text-base-semibold text-ink-gray-9">
          {{ __('Account Info & Security') }}
        </div>
        <div
          class="flex items-center justify-between mt-6 max-sm:flex-col max-sm:items-stretch max-sm:gap-2"
        >
          <div class="flex flex-col gap-1">
            <span class="text-base-medium text-ink-gray-8">
              {{ __('Availability') }}
            </span>
            <span class="text-p-sm text-ink-gray-6">
              {{
                __(
                  "Set your availability so your team knows when you're reachable.",
                )
              }}
            </span>
          </div>
          <AvailabilitySelect />
        </div>
        <div
          class="flex items-center justify-between mt-6 max-sm:flex-col max-sm:items-stretch max-sm:gap-2"
        >
          <div class="flex flex-col gap-1">
            <span class="text-base-medium text-ink-gray-8">
              {{ __('Landing page') }}
            </span>
            <span class="text-p-sm text-ink-gray-6">
              {{ __('Choose the page CRM opens to.') }}
            </span>
          </div>
          <LandingPageSelect />
        </div>
        <div
          v-if="settings.doc?.enable_morning_digest"
          class="flex items-center justify-between mt-6 max-sm:gap-4"
        >
          <div class="flex flex-col gap-1">
            <span class="text-base-medium text-ink-gray-8">
              {{ __('Morning digest email') }}
            </span>
            <span class="text-p-sm text-ink-gray-6">
              {{
                __(
                  'Get your follow-ups, replies, new assignments and tasks by email at about 8 AM.',
                )
              }}
            </span>
          </div>
          <MorningDigestSwitch />
        </div>
        <div
          class="flex items-center justify-between mt-6 max-sm:flex-col max-sm:items-stretch max-sm:gap-2"
        >
          <div class="flex flex-col gap-1">
            <span class="text-base-medium text-ink-gray-8">
              {{ __('Emails & Signature') }}
            </span>
            <span class="text-p-sm text-ink-gray-6">
              {{
                __(
                  'Manage your account emails and email signature for communication.',
                )
              }}
            </span>
          </div>
          <Button
            :label="__('Configure')"
            @click="emit('updateStep', 'user-email-settings')"
          />
        </div>
        <div
          class="flex items-center justify-between mt-6 max-sm:flex-col max-sm:items-stretch max-sm:gap-2"
        >
          <div class="flex flex-col gap-1">
            <span class="text-base-medium text-ink-gray-8">
              {{ __('Password') }}
            </span>
            <span class="text-p-sm text-ink-gray-6">
              {{ __('Change your account password for security.') }}
            </span>
          </div>
          <Button
            :label="__('Change Password')"
            @click="showChangePasswordModal = true"
          />
        </div>
      </div>
    </template>
  </SettingsLayoutBase>
  <ChangePasswordModal
    v-if="showChangePasswordModal"
    v-model="showChangePasswordModal"
  />
</template>

<script setup>
import EditIcon from '@/components/Icons/EditIcon.vue'
import SettingsLayoutBase from '@/components/Layouts/SettingsLayoutBase.vue'
import ChangePasswordModal from '@/components/Modals/ChangePasswordModal.vue'
import AvailabilitySelect from './AvailabilitySelect.vue'
import LandingPageSelect from './LandingPageSelect.vue'
import MorningDigestSwitch from './MorningDigestSwitch.vue'
import AvailabilityDot from '@/components/AvailabilityDot.vue'
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts'
import { SHORTCUTS, matchesShortcut } from '@/utils/shortcuts'
import { getSettings } from '@/stores/settings'
import { validateIsImageFile } from '@/utils'
import {
  Avatar,
  TextInput,
  FileUploader,
  LoadingIndicator,
  toast,
  Tooltip,
  createDocumentResource,
} from 'frappe-ui'
import { ref, computed, inject, useTemplateRef, nextTick } from 'vue'

const emit = defineEmits(['updateStep'])

const { _settings: settings } = getSettings()

const { user: sessionUser } = inject('session')
const user = createDocumentResource({ doctype: 'User', name: sessionUser })

const showChangePasswordModal = ref(false)
const isHoveringRemove = ref(false)
const editName = ref(false)

const profileTooltipText = computed(() => {
  if (isHoveringRemove.value) return __('Remove Photo')
  return user.doc.user_image ? __('Change Photo') : __('Upload Photo')
})

const fullNameRef = useTemplateRef('fullNameRef')
const fullName = computed({
  get: () =>
    [user.doc.first_name, user.doc.last_name].filter(Boolean).join(' '),
  set: (val) => {
    const [firstName, ...lastName] = val.split(' ')
    user.doc.first_name = firstName
    user.doc.last_name = lastName.join(' ')
  },
})

function editFullName() {
  editName.value = true
  nextTick(() => fullNameRef.value?.focus())
}

const isDirty = computed(() => {
  return JSON.stringify(user.doc) !== JSON.stringify(user.originalDoc)
})

function save() {
  if (!isDirty.value) {
    editName.value = false
    return
  }

  user.save.submit(null, {
    onSuccess: () => {
      editName.value = false
      toast.success(__('Profile updated successfully'))
    },
    onError: (err) => {
      toast.error(err.message + ': ' + err.messages[0])
    },
  })
}

function updateImage(fileUrl = '') {
  isHoveringRemove.value = false
  user.doc.user_image = fileUrl
  save()
}

useKeyboardShortcuts({
  ignoreTyping: false,
  shortcuts: [
    {
      match: (e) => matchesShortcut(e, SHORTCUTS.save),
      action: () => {
        if (isDirty.value) {
          save()
        }
      },
    },
  ],
})
</script>
