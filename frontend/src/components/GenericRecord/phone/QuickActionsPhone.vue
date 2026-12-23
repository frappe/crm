<!-- A phone record's quick actions, at the foot of the page: at most four, then More with the rest and the record's own actions. -->
<template>
  <!-- Attach opens the phone's own file picker and uploads to the record -->
  <FileUploader
    :doctype="doctype"
    :docname="name"
    folder="Home/Attachments"
    :private="attachOptions.isPrivate"
    :fileTypes="attachOptions.fileTypes"
    :validateFile="(file) => getAttachError(file, attachOptions)"
    @success="(file) => emit('attached', file)"
    @failure="onUploadFailure"
  >
    <template #default="{ openFileSelector, uploading, progress }">
      <nav
        :ref="
          (element) => {
            selectFile = openFileSelector
            bar = element
          }
        "
        class="grid shrink-0 auto-cols-fr grid-flow-col border-t border-outline-gray-2 bg-surface-base pb-[env(safe-area-inset-bottom)]"
        :aria-label="__('Quick actions')"
        data-quick-actions-phone
      >
        <button
          v-for="action in shown"
          :key="action.key"
          type="button"
          :class="BUTTON_CLASS"
          :disabled="action.key === 'attach' && uploading"
          @click="run(action.key, openFileSelector)"
        >
          <span
            v-if="typeof action.icon === 'string'"
            :class="action.icon"
            class="size-5"
            aria-hidden="true"
          />
          <component
            :is="action.icon"
            v-else-if="action.icon"
            class="size-5"
            aria-hidden="true"
          />
          <span class="text-xs-medium">
            {{
              action.key === 'attach' && uploading
                ? `${progress}%`
                : __(action.shortLabel || action.label)
            }}
          </span>
        </button>
        <DropdownSheet
          :options="getMoreOptions(openFileSelector)"
          :title="title"
        >
          <button type="button" :class="BUTTON_CLASS" class="w-full">
            <span class="lucide-ellipsis size-5" aria-hidden="true" />
            <span class="text-xs-medium">{{ __('More') }}</span>
          </button>
        </DropdownSheet>
      </nav>
    </template>
  </FileUploader>
  <ConfirmSheet
    v-if="canResetLayout"
    v-model:open="isResetAsked"
    :title="__('Reset to team layout?')"
    :message="__('Your own layout of this page will be removed.')"
    :confirmLabel="__('Reset to team layout')"
    @confirm="resetLayout"
  />
</template>

<script setup>
import { getHeaderActionGroups } from '@/utils/pageExtensions'
import DropdownSheet from '@/components/DropdownSheet.vue'
import ConfirmSheet from '@/components/GenericRecord/phone/ConfirmSheet.vue'
import {
  SHOWN_QUICK_ACTIONS,
  getAttachError,
  getAttachOptions,
} from '@/utils/recordPagePhone'
import { FileUploader, toast, useCall } from 'frappe-ui'
import { useCallPillBand } from '@/composables/callPill'
import { useToastsAbovePhoneBar } from '@/composables/phoneShell'
import { computed, ref } from 'vue'

// a minimized call's bar and the toasts sit above this bar
const bar = ref(null)
useCallPillBand(bar, true)
useToastsAbovePhoneBar(bar)

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  /** The More sheet's title: the record's. */
  title: { type: String, required: true },
  /** `{ key, label, shortLabel, icon }` in bar order (getQuickActions); the bar shows `shortLabel` when set. */
  actions: { type: Array, required: true },
  canDuplicate: { type: Boolean, default: false },
  canDelete: { type: Boolean, default: false },
  /** The page's header actions, as the desktop header shows them. */
  headerActions: { type: Array, default: () => [] },
  /** Whether the user has their own layout of the page: More offers Reset to team layout. */
  canResetLayout: { type: Boolean, default: false },
})

const emit = defineEmits([
  'run',
  'attached',
  'duplicate',
  'openDesk',
  'resetLayout',
  'delete',
])

const isResetAsked = ref(false)

function resetLayout() {
  isResetAsked.value = false
  emit('resetLayout')
}

const BUTTON_CLASS =
  'flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-ink-gray-7 active:bg-surface-gray-2'

const shown = computed(() => props.actions.slice(0, SHOWN_QUICK_ACTIONS))

// the uploader's file picker, for an Upload from elsewhere on the page
let selectFile = null
defineExpose({ attach: () => selectFile?.() })

// the desktop uploader's defaults, and cache
const uploaderDefaults = useCall({
  url: '/api/v2/method/crm.api.record.ui.get_file_uploader_defaults',
  params: { doctype: props.doctype },
  cacheKey: ['file_uploader_defaults', props.doctype],
})
const attachOptions = computed(() => getAttachOptions(uploaderDefaults.data))

// a file the checks turned down says why
function onUploadFailure(error) {
  if (typeof error === 'string') toast.warning(error)
  else toast.error(__('Could not upload the file'))
}

function run(key, openFileSelector) {
  if (key === 'attach') openFileSelector()
  else emit('run', key)
}

function getMoreOptions(openFileSelector) {
  const overflow = props.actions.slice(SHOWN_QUICK_ACTIONS)
  return [
    overflow.length && {
      group: 'Quick actions',
      hideLabel: true,
      options: overflow.map((action) => ({
        label: __(action.label),
        icon: action.icon,
        onClick: () => run(action.key, openFileSelector),
      })),
    },
    {
      group: 'Record',
      hideLabel: true,
      options: [
        { label: __('Copy link'), icon: 'lucide-link', onClick: copyLink },
        {
          label: __('Copy record ID'),
          icon: 'lucide-copy',
          onClick: () => copyText(props.name, __('Record ID copied')),
        },
        props.canDuplicate && {
          label: __('Duplicate'),
          icon: 'lucide-copy',
          onClick: () => emit('duplicate'),
        },
        props.canResetLayout && {
          label: __('Reset to team layout'),
          icon: 'lucide-rotate-ccw',
          onClick: () => (isResetAsked.value = true),
        },
        {
          label: __('Open in Desk'),
          icon: 'lucide-external-link',
          onClick: () => emit('openDesk'),
        },
      ].filter(Boolean),
    },
    ...getHeaderActionGroups(props.headerActions),
    props.canDelete && {
      group: 'Delete',
      hideLabel: true,
      options: [
        {
          label: __('Delete'),
          icon: 'lucide-trash-2',
          theme: 'red',
          onClick: () => emit('delete'),
        },
      ],
    },
  ].filter(Boolean)
}

function copyLink() {
  return copyText(window.location.href.split('#')[0], __('Link copied'))
}

async function copyText(text, message) {
  await navigator.clipboard.writeText(text)
  toast.success(message)
}
</script>

<style>
/* the minimized email writer's pill sits above this bar, with the pill's own gap */
body:has([data-quick-actions-phone]) {
  --email-pill-bottom: calc(4.5rem + env(safe-area-inset-bottom));
}
</style>
