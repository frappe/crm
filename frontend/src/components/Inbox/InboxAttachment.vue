<!-- An email's attachment in the Inbox pane, as Suite Mail draws it: a file tile, the name and size on one line, a download button. The size shows when the email row carries it. A click opens the file; right-click offers Open, Download and Copy link. -->
<template>
  <ActionContextMenu :groups="menu" :title="name">
    <div
      class="flex max-w-80 cursor-pointer items-center gap-3 rounded-4 border border-outline-gray-2 p-2 hover:border-outline-gray-3"
      role="link"
      tabindex="0"
      @click="open"
      @keydown.enter="open"
    >
      <span
        class="flex size-9 shrink-0 items-center justify-center rounded-3 bg-surface-gray-2 text-ink-gray-6"
        aria-hidden="true"
      >
        <span class="size-5" :class="icon" />
      </span>
      <Tooltip :text="name">
        <span class="min-w-0 flex-1 truncate text-base text-ink-gray-8">
          {{ name }}
        </span>
      </Tooltip>
      <span v-if="size" class="-ml-1 shrink-0 text-sm text-ink-gray-5">
        {{ size }}
      </span>
      <Button
        variant="ghost"
        icon="lucide-download"
        class="shrink-0"
        :label="__('Download {0}', [name])"
        :tooltip="__('Download')"
        @click.stop="download"
      />
    </div>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { convertSize, copyToClipboard } from '@/utils'
import { Button, Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** `{ file_url, file_name, file_size }`, as an email row carries it. */
  file: { type: Object, required: true },
})

const name = computed(
  () => props.file.file_name || props.file.file_url.split('/').pop(),
)

const size = computed(() =>
  props.file.file_size ? convertSize(props.file.file_size) : '',
)

const ICONS = {
  image: 'lucide-file-image',
  pdf: 'lucide-file-text',
  sheet: 'lucide-file-spreadsheet',
  archive: 'lucide-file-archive',
}
const KINDS = {
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'],
  pdf: ['pdf', 'doc', 'docx', 'txt'],
  sheet: ['xls', 'xlsx', 'csv'],
  archive: ['zip', 'gz', 'rar', '7z'],
}
const icon = computed(() => {
  const extension = name.value.split('.').pop().toLowerCase()
  const kind = Object.keys(KINDS).find((k) => KINDS[k].includes(extension))
  return ICONS[kind] || 'lucide-file'
})

const url = () => new URL(props.file.file_url, window.location.origin).href

function open() {
  window.open(url(), '_blank', 'noopener')
}

function download() {
  const link = document.createElement('a')
  link.href = url()
  link.download = name.value
  link.click()
}

const menu = computed(() => [
  {
    items: [
      { label: __('Open'), icon: 'lucide-external-link', onClick: open },
      { label: __('Download'), icon: 'lucide-download', onClick: download },
      {
        label: __('Copy link'),
        icon: 'lucide-link',
        onClick: () => copyToClipboard(url()),
      },
    ],
  },
])
</script>
