<!-- A field of several values with one primary, as a contact's emails: pick the primary, add,
     edit and remove. A popover on a computer, a bottom sheet on a phone. -->
<template>
  <DefineTrigger v-slot="{ open }">
    <Button
      :label="value"
      class="dropdown-button flex w-full min-w-0 items-center !justify-between bg-surface-base !px-2.5 py-1.5 text-base text-ink-gray-8 placeholder-ink-gray-4 transition-colors hover:bg-surface-base focus:bg-surface-base focus:outline-none focus:ring-0"
    >
      <div v-if="value" class="truncate text-left">{{ value }}</div>
      <div
        v-else
        class="truncate text-left text-base leading-5 text-ink-gray-4"
      >
        {{ placeholder }}
      </div>
      <template #suffix>
        <span
          :class="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
          class="h-4 text-ink-gray-5"
          aria-hidden="true"
        />
      </template>
    </Button>
  </DefineTrigger>
  <DefineOptions>
    <div class="space-y-1">
      <PrimaryDropdownItem
        v-for="option in options"
        :key="option.name || option.value"
        :option="option"
        :placeholder="itemPlaceholder"
        :validate="validate"
      />
      <PrimaryDropdownItem
        v-if="draft"
        :option="draft"
        :placeholder="itemPlaceholder"
        :validate="validate"
      />
      <div v-if="!options.length && !draft">
        <div class="p-1.5 pl-3 pr-4 text-base text-ink-gray-4">
          {{ __('No {0} available', [label]) }}
        </div>
      </div>
    </div>
    <div v-if="!draft" class="pt-1.5">
      <Button
        variant="ghost"
        class="w-full !justify-start"
        :label="__('Create New')"
        iconLeft="lucide-plus"
        @click="addDraft"
      />
    </div>
  </DefineOptions>
  <template v-if="isPhone">
    <span class="contents" @click="sheetOpen = true">
      <ReuseTrigger :open="sheetOpen" />
    </span>
    <BottomSheet v-model:open="sheetOpen" :title="label">
      <div class="space-y-1.5 divide-y divide-outline-gray-1 px-2 pb-8">
        <ReuseOptions />
      </div>
    </BottomSheet>
  </template>
  <Popover v-else v-model:open="popoverOpen" bare>
    <template #trigger="{ open }">
      <ReuseTrigger :open="open" />
    </template>
    <template #default>
      <div
        class="my-2 p-1.5 w-72 space-y-1.5 divide-y divide-outline-gray-1 rounded-6 bg-surface-elevation-2 shadow-2xl ring-1 ring-black ring-opacity-5 focus:outline-none"
      >
        <ReuseOptions />
      </div>
    </template>
  </Popover>
</template>

<script setup>
import PrimaryDropdownItem from '@/components/PrimaryDropdownItem.vue'
import { isPhone, useBackClose } from '@/composables/phone'
import { createReusableTemplate } from '@vueuse/core'
import { BottomSheet, Popover } from 'frappe-ui'
import { ref } from 'vue'

const props = defineProps({
  value: { type: [String, Number], default: '' },
  placeholder: { type: String, default: '' },
  itemPlaceholder: { type: String, default: '' },
  options: { type: Array, default: () => [] },
  validate: { type: Function, default: null },
  onCreate: { type: Function, default: null },
  label: { type: String, default: '' },
  /** Opens the list as it mounts, as a side panel row opened by a click does. */
  defaultOpen: { type: Boolean, default: false },
})

const [DefineTrigger, ReuseTrigger] = createReusableTemplate()
const [DefineOptions, ReuseOptions] = createReusableTemplate()

const sheetOpen = ref(props.defaultOpen)
const popoverOpen = ref(props.defaultOpen)
useBackClose(
  () => sheetOpen.value,
  () => (sheetOpen.value = false),
)

// Drafted here, never in the parent's doc, so an incomplete value can't leak
// into an auto-save
const draft = ref(null)

function addDraft() {
  draft.value = {
    value: '',
    selected: false,
    onSave: async (option) => {
      // On failure the draft stays, so the value remains editable
      const created = await props.onCreate?.(option.value)
      if (created) draft.value = null
      return created
    },
    onDelete: () => (draft.value = null),
  }
}
</script>

<style scoped>
.dropdown-button {
  border-color: transparent;
  background: transparent;
  /* A shrink-0 flex child with min-width:auto overflows on long values */
  min-width: 0;
}

/* The truncate span Button wraps the value in needs to shrink too */
:deep(.dropdown-button > span) {
  min-width: 0;
  flex: 1;
}
</style>
