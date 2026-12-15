<!-- A page's field finder, shared by the record pages and the DocType page: a dialog near the top, as Search is, open while the URL hash is "#find-field" (fieldFinder.js). A search line, then the rows by group, each its label and, at the right, where it is; ↑ ↓ move, ↵ picks, Esc closes. ⌘J (Ctrl+J) opens and closes it, also while typing. A pick closes it, then emits the row; the page shows it. -->
<template>
  <Dialog
    :open="isFieldFinderOpen && enabled"
    bare
    size="xl"
    position="top"
    padding-top="10vh"
    @update:open="(open) => open || closeFieldFinder()"
  >
    <ListboxRoot ref="listbox" highlightOnHover class="flex flex-col">
      <div class="flex items-center border-b border-outline-gray-1 px-1">
        <span
          class="lucide-search ms-3 size-4 shrink-0 text-ink-gray-4"
          aria-hidden="true"
        />
        <ListboxFilter
          v-model="query"
          autoFocus
          :placeholder="label"
          :aria-label="label"
          class="w-full min-w-0 border-none bg-transparent py-3.5 pe-4 ps-3 text-base text-ink-gray-8 placeholder-ink-gray-4 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
          autocomplete="off"
          spellcheck="false"
        />
      </div>
      <ScrollArea viewportClass="max-h-[380px] min-h-[7rem] py-2">
        <ListboxContent>
          <p
            v-if="!groups.length"
            class="py-12 text-center text-base text-ink-gray-4"
          >
            {{ __('Nothing matches “{0}”', [query.trim()]) }}
          </p>
          <ListboxGroup v-for="group in groups" :key="group.name">
            <ListboxGroupLabel
              class="px-4 pb-1 pt-2 text-xs font-medium text-ink-gray-4"
            >
              {{ group.label }}
            </ListboxGroupLabel>
            <ListboxItem
              v-for="item in group.items"
              :key="item.key"
              :value="item"
              class="mx-2 flex h-9 cursor-pointer items-center gap-3 rounded-4 px-2 text-sm text-ink-gray-6 data-[highlighted]:bg-surface-gray-2 data-[highlighted]:text-ink-gray-9"
              @select="pick(item, group.name)"
            >
              <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
              <span class="w-40 shrink-0 truncate text-end text-ink-gray-5">
                {{ item.suffix }}
              </span>
            </ListboxItem>
          </ListboxGroup>
        </ListboxContent>
      </ScrollArea>
    </ListboxRoot>
  </Dialog>
</template>

<script setup>
import {
  closeFieldFinder,
  isFieldFinderOpen,
  toggleFieldFinder,
} from '@/composables/fieldFinder'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { SHORTCUTS } from '@/utils/shortcuts'
import { Dialog, ScrollArea } from 'frappe-ui'
import {
  ListboxContent,
  ListboxFilter,
  ListboxGroup,
  ListboxGroupLabel,
  ListboxItem,
  ListboxRoot,
} from 'reka-ui'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'

const props = defineProps({
  /** The search's placeholder. */
  label: { type: String, required: true },
  /** `(query) => [{ name, label, items: [{ key, label, suffix }] }]`: the rows by group. */
  getGroups: { type: Function, required: true },
  /** Whether the page has it now (loaded, on a computer): ⌘J and the address open it only then. */
  enabled: { type: Boolean, default: true },
})
const emit = defineEmits(['pick'])

const query = ref('')
const groups = computed(() =>
  props.getGroups(query.value).filter((group) => group.items.length),
)

// every opening starts empty, on the first row
const listbox = useTemplateRef('listbox')
watch(
  () => isFieldFinderOpen.value && props.enabled,
  async (isOpen) => {
    if (!isOpen) return
    query.value = ''
    await nextTick()
    listbox.value?.highlightFirstItem()
  },
  { immediate: true },
)

// the page shows the row once the dialog is gone, so the cursor it gives
// back on leaving does not take the place of the field's
async function pick(item, group) {
  const dialog = listbox.value?.$el
  await closeFieldFinder()
  while (dialog?.isConnected) await new Promise(requestAnimationFrame)
  emit('pick', item, group)
}

// over another dialog (Search, Customize) the key is that dialog's
const isOverOtherDialog = () =>
  !isFieldFinderOpen.value &&
  Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'))

useShortcut({
  shortcut: SHORTCUTS.findField,
  whileTyping: true,
  enabled: () => props.enabled && !isOverOtherDialog(),
  action: toggleFieldFinder,
})
</script>
