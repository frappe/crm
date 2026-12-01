<!-- A phone record's Details: the side panel's sections, then the other fields, labels above controls, in a tall sheet. -->
<template>
  <BottomSheet v-model:open="open" :title="__('Details')">
    <div class="flex flex-col">
      <RecordPeople
        class="mx-4 mb-5 border-b border-outline-elevation-2 pb-3"
        :doctype="doctype"
        :name="name"
        :meta="meta"
        :title="title"
        @changed="emit('peopleChanged')"
      />
      <div class="px-4 pb-6">
        <template v-if="blocks.length">
          <template v-for="(block, index) in blocks" :key="block.key">
            <!-- FieldLayout drops its first section's border; a run after a script's section keeps one -->
            <FieldLayout
              v-if="block.sections"
              :class="{
                'mt-5 border-t border-outline-elevation-2 pt-5': index,
              }"
              :tabs="[{ name: 'details', sections: block.sections }]"
              :data="document.doc"
              :doctype="doctype"
              :docname="name"
            />
            <!-- a script's panel section draws its own component -->
            <section
              v-else
              class="flex flex-col gap-3"
              :class="{
                'mt-5 border-t border-outline-elevation-2 pt-5': index,
              }"
            >
              <h3
                v-if="block.section.label && !block.section.hideLabel"
                class="text-sm text-ink-gray-5"
              >
                {{ __(block.section.label) }}
              </h3>
              <component
                :is="block.section.component"
                v-bind="getScriptProps(block.section, 'section')"
              />
            </section>
          </template>
        </template>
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
import RecordPeople from '@/components/GenericRecord/people/RecordPeople.vue'
import { providePhonePickers, useBackClose } from '@/composables/phone'
import { useDocument } from '@/data/document'
import { getDetailsBlocks, getDetailsSections } from '@/utils/recordPagePhone'
import { BottomSheet, LoadingIndicator, createResource } from 'frappe-ui'
import { computed, provide, shallowRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  meta: { type: Object, required: true },
  title: { type: String, required: true },
  /** The Side Panel layout's sections with a script's panelSections, shown first. */
  panelSections: { type: Array, default: () => [] },
  /** The props a script's panel section component gets. */
  getScriptProps: { type: Function, required: true },
  isUnsaved: { type: Boolean, default: false },
  unsavedCount: { type: Number, default: 0 },
  saving: { type: Boolean, default: false },
})

const emit = defineEmits(['discard', 'save', 'peopleChanged'])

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

const blocks = computed(() =>
  layout.value?.data
    ? getDetailsBlocks(
        getDetailsSections(props.panelSections, layout.value.data),
      )
    : [],
)
</script>
