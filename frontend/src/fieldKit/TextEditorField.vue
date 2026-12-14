<!-- The kit's Text Editor, with its value drawn in the editor's own frame until the
     editor is ready. The editor fills in its text only after it mounts, so without
     this a form first draws an empty box and then grows, and a dialog around it
     jumps. The preview has the editor's frame, so the field has its final height
     at once.
     A side panel row and a read-only field draw as the kit draws them.
     Drop after frappe's TextEditorField draws its value while it loads. -->
<template>
  <component :is="control" v-if="!previews" v-bind="$attrs" />
  <div v-else ref="root" class="relative">
    <!-- out of the flow until ready: its loading box is not the editor's height -->
    <component
      :is="control"
      v-bind="$attrs"
      :class="{ 'invisible absolute inset-x-0 top-0': !isReady }"
    />
    <div
      v-if="!isReady"
      class="pointer-events-none space-y-1.5"
      aria-hidden="true"
      data-slot="text-editor-preview"
    >
      <FormLabel
        v-if="$attrs.field?.label"
        :label="$attrs.field.label"
        :required="$attrs.field.reqd"
      />
      <div class="rounded-4 border border-[--surface-gray-2] bg-surface-gray-2">
        <div class="flex border-b border-outline-gray-1 p-1">
          <div class="h-7" />
        </div>
        <!-- eslint-disable vue/no-v-html: sanitized, and laid out as the editor lays out its blocks -->
        <div
          class="tiptap prose prose-sm min-h-32 max-w-full overflow-hidden px-3 py-2 ProseMirror"
          :style="{ maxHeight }"
          v-html="html"
        />
        <!-- eslint-enable vue/no-v-html -->
      </div>
    </div>
  </div>
</template>

<script setup>
import { sanitizeHTML } from '@/utils'
import { useMutationObserver } from '@vueuse/core'
import { FormLabel } from 'frappe-ui'
import { computed, ref, useAttrs } from 'vue'

defineOptions({ inheritAttrs: false })

defineProps({
  // the kit's Text Editor, which this one replaces in the registry (fieldTypes.js)
  control: { type: [Object, Function], required: true },
})

const attrs = useAttrs()
const root = ref(null)
const isReady = ref(false)

// fixed while the field lives: switching branches would mount a second editor
const previews = !attrs.panel && !attrs.field?.readOnly
const html = computed(() =>
  toEditorBlocks(sanitizeHTML(attrs.modelValue || '')),
)
// as the kit's editor body: the field's maxHeight, else half the window
const maxHeight = computed(() => {
  const height = attrs.field?.maxHeight?.trim()
  if (!height) return '50vh'
  return /^\d+(\.\d+)?$/.test(height) ? `${height}px` : height
})

useMutationObserver(
  root,
  () => {
    if (root.value?.querySelector('.ProseMirror[contenteditable]'))
      isReady.value = true
  },
  { childList: true, subtree: true, attributes: true },
)

// the blocks as the editor lays them out: a list item's text sits in a
// paragraph, which has its own margins, and a last block that is not a
// paragraph (a list, a heading, a quote) gets an empty one after it
function toEditorBlocks(value) {
  if (!value.trim()) return value
  const doc = new DOMParser().parseFromString(value, 'text/html')
  for (const item of doc.querySelectorAll('li')) {
    if (item.firstElementChild?.tagName === 'P') continue
    const paragraph = doc.createElement('p')
    paragraph.append(...[...item.childNodes].filter((n) => !isList(n)))
    item.prepend(paragraph)
  }
  const last = doc.body.lastElementChild
  if (last && last.tagName !== 'P') {
    const trailing = doc.createElement('p')
    trailing.append(doc.createElement('br'))
    doc.body.append(trailing)
  }
  return doc.body.innerHTML
}

function isList(node) {
  return node.nodeType === 1 && ['UL', 'OL'].includes(node.tagName)
}
</script>
