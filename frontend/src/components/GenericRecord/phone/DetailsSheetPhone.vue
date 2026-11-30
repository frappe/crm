<!-- A phone record's Details: the side panel's sections, then the other fields, labels above controls, in a tall sheet. -->
<template>
  <BottomSheet v-model:open="open" :title="__('Details')">
    <div class="flex flex-col">
      <div class="px-4 pb-6">
        <FieldLayout
          v-if="sections.length"
          :tabs="[{ name: 'details', sections }]"
          :data="document.doc"
          :doctype="doctype"
          :docname="name"
        />
        <div v-else class="grid place-items-center py-10">
          <LoadingIndicator class="size-5 text-ink-gray-5" />
        </div>
      </div>
      <DiscardSaveBar
        v-if="isUnsaved"
        class="sticky bottom-0 z-10"
        :count="unsavedCount"
        :saving="saving"
        @discard="emit('discard')"
        @save="emit('save')"
      />
    </div>
  </BottomSheet>
</template>

<script setup>
import DiscardSaveBar from '@/components/DiscardSaveBar.vue'
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import { providePhonePickers, useBackClose } from '@/composables/phone'
import { useDocument } from '@/data/document'
import { getDetailsSections } from '@/utils/recordPagePhone'
import { BottomSheet, LoadingIndicator, createResource } from 'frappe-ui'
import { computed, provide, shallowRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  /** The Side Panel layout's sections, shown first. */
  panelSections: { type: Array, default: () => [] },
  isUnsaved: { type: Boolean, default: false },
  unsavedCount: { type: Number, default: 0 },
  saving: { type: Boolean, default: false },
})

const emit = defineEmits(['discard', 'save'])

const open = defineModel('open', { type: Boolean, default: false })

providePhonePickers()
provide('quietSectionHeadings', true)

useBackClose(
  () => open.value,
  () => (open.value = false),
)

const { document } = useDocument(props.doctype, props.name)

// the same layout, and cache, as the desktop Details tab; made when the sheet
// first opens, as a record page may never open it
const layout = shallowRef(null)
watch(open, (isOpen) => {
  if (!isOpen || layout.value) return
  layout.value = createResource({
    url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
    cache: ['DataFields', props.doctype],
    params: { doctype: props.doctype, type: 'Data Fields' },
    auto: true,
  })
})

const sections = computed(() =>
  layout.value?.data
    ? getDetailsSections(props.panelSections, layout.value.data)
    : [],
)
</script>
