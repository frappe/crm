<template>
  <template v-if="isMobileView">
    <BottomSheet
      :open="open"
      :dismissible="false"
      :aria-label="__('Edit form')"
      @update:open="(value) => !value && cancel()"
    >
      <div
        v-if="work"
        class="flex flex-col"
        :style="{ height: 'calc(90dvh - 26px)' }"
        @keydown.esc="onEscape"
      >
        <div class="flex h-12 shrink-0 items-center gap-2 px-4">
          <span class="flex-1 truncate text-lg font-semibold text-ink-gray-9">
            {{ __('Edit form') }}
          </span>
          <Button variant="solid" size="md" :label="__('Done')" @click="done" />
          <Button
            variant="ghost"
            size="lg"
            icon="lucide-x"
            :label="__('Cancel')"
            @click="cancel"
          />
        </div>
        <div
          class="min-h-0 flex-1 overflow-y-auto bg-surface-gray-1 p-4 dark:bg-surface-base"
        >
          <FormEditorCard
            phone
            :model="work"
            :selection
            :pickable
            :field-noun="fieldNoun"
            :max-columns="maxColumns"
            @select="openSheet"
            @add="add"
            @remove="remove"
          />
          <Button
            class="mt-4"
            variant="ghost"
            size="lg"
            icon-left="lucide-settings-2"
            :label="__('Form settings')"
            @click="openSheet({ kind: 'form' })"
          />
        </div>
      </div>
    </BottomSheet>
    <BottomSheet
      :open="open && isSheetOpen"
      :aria-label="__('Edit form')"
      @update:open="(value) => !value && closeSheet()"
    >
      <FormEditorPanel
        v-if="work"
        phone
        :model="work"
        :selection
        :max-columns="maxColumns"
        :field-noun="fieldNoun"
        :locked-hint="lockedHint"
        @select="select"
        @remove="remove"
        @close="closeSheet"
      />
    </BottomSheet>
  </template>

  <Dialog
    v-else
    :open="open"
    size="7xl"
    bare
    :dismissible="false"
    @update:open="(value) => !value && cancel()"
  >
    <div
      v-if="work"
      class="flex h-[min(880px,calc(100vh-96px))] flex-col bg-surface-elevation-2"
      @keydown.esc="onEscape"
    >
      <div
        class="flex h-14 shrink-0 items-center gap-2 border-b border-outline-gray-1 px-6"
      >
        <Dialog.Title class="flex-1 text-lg font-semibold text-ink-gray-9">
          {{ __('Edit form') }}
        </Dialog.Title>
        <Button variant="solid" :label="__('Done')" @click="done" />
        <Button
          variant="ghost"
          icon="lucide-x"
          :label="__('Cancel')"
          :tooltip="__('Cancel')"
          @click="cancel"
        />
      </div>
      <FormEditorStage
        v-model:selection="selection"
        class="flex-1"
        :model="work"
        :catalog
        :max-columns="maxColumns"
        :field-noun="fieldNoun"
        :locked-hint="lockedHint"
      />
    </div>
  </Dialog>
</template>

<script setup>
import FormEditorCard from './FormEditorCard.vue'
import FormEditorPanel from './FormEditorPanel.vue'
import FormEditorStage from './FormEditorStage.vue'
import { cloneModel } from './formModel'
import { FORM_SELECTION, useFormEditor } from './useFormEditor'
import { isMobileView } from '@/composables/settings'
import { BottomSheet, Button, Dialog } from 'frappe-ui'
import { ref, watch } from 'vue'

/*
 * The form editor: the form as visitors see it in a card, and the settings of
 * what is selected beside it (a sheet on a phone). It works on a copy of
 * `draft`: Done hands the copy back as `update:draft`, Cancel drops it.
 */
const props = defineProps({
  open: { type: Boolean, default: false },
  // a form editor model (formModel.js)
  draft: { type: Object, default: null },
  // fields of the doctype that can go on the form: { fieldname, label, fieldtype, options, reqd }
  catalog: { type: Array, default: () => [] },
  maxColumns: { type: Number, default: 2 },
  // "Lead field": what a field of the form's doctype is called
  fieldNoun: { type: String, required: true },
  lockedHint: { type: String, required: true },
})
const emit = defineEmits(['update:open', 'update:draft'])

const work = ref(null)
const selection = ref(FORM_SELECTION)
const isSheetOpen = ref(false)

const { pickable, select, add, remove } = useFormEditor(work, selection, {
  catalog: () => props.catalog,
})

watch(
  () => props.open,
  (isOpen) => {
    work.value = isOpen && props.draft ? cloneModel(props.draft) : null
    selection.value = FORM_SELECTION
    isSheetOpen.value = false
  },
  { immediate: true },
)

function openSheet(next) {
  select(next)
  isSheetOpen.value = true
}

function closeSheet() {
  isSheetOpen.value = false
  select(FORM_SELECTION)
}

/* Esc first clears the selection, then cancels. */
function onEscape(event) {
  event.preventDefault()
  if (selection.value.kind !== 'form') return select(FORM_SELECTION)
  cancel()
}

function done() {
  emit('update:draft', work.value)
  emit('update:open', false)
}

function cancel() {
  emit('update:open', false)
}
</script>
