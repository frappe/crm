<!-- A desktop record's side panel, as desk v2 draws it: 380px wide, dragged between 320 and
     640, and collapsed to a 48px strip of quick-action icons by a click on its edge. -->
<template>
  <Resizer
    side="right"
    :defaultWidth="380"
    :minWidth="320"
    :maxWidth="640"
    storageKey="recordPanelWidth"
    collapsible
    class="flex h-full flex-col border-l"
  >
    <template #default="{ collapsed }">
      <div v-if="collapsed" class="flex flex-col items-center py-3">
        <RecordQuickActions
          vertical
          :actions="actions"
          @run="(key) => emit('run', key)"
        />
      </div>
      <div v-else class="flex h-full min-h-0 flex-col overflow-hidden">
        <div class="border-b">
          <RecordSummary
            :meta="meta"
            :doc="document.doc"
            :title="title"
            :name="name"
            :isReadOnly="isReadOnly"
            :actions="actions"
            :getScriptProps="getScriptProps"
            @setImage="(url) => emit('setImage', url)"
            @run="(key) => emit('run', key)"
          />
        </div>
        <!-- an SLA that leads the sections joins the people rows -->
        <div class="flex flex-col gap-2 border-b px-4 py-3">
          <RecordPeople
            :doctype="doctype"
            :name="name"
            :meta="meta"
            :title="title"
            @changed="emit('peopleChanged')"
          />
          <component
            :is="leadSla.component"
            v-if="leadSla"
            v-bind="getScriptProps(leadSla, 'section')"
          />
        </div>
        <!-- the sections, Connections among them, in one scroll so their headers stick -->
        <div
          class="flex min-h-0 flex-1 flex-col overflow-y-auto [&>.sections]:shrink-0 [&>.sections]:overflow-visible"
        >
          <SidePanelLayout
            v-if="sections"
            :sections="restSections"
            :doctype="doctype"
            :docname="name"
            detailsTab="details"
            @reload="emit('reloadSections')"
          >
            <template #default="{ section }">
              <component
                :is="section.component"
                v-if="section.component"
                v-bind="getScriptProps(section, 'section')"
              />
            </template>
          </SidePanelLayout>
        </div>
      </div>
    </template>
  </Resizer>
</template>

<script setup>
import RecordPeople from '@/components/GenericRecord/people/RecordPeople.vue'
import RecordQuickActions from '@/components/GenericRecord/RecordQuickActions.vue'
import RecordSummary from '@/components/GenericRecord/RecordSummary.vue'
import Resizer from '@/components/Resizer.vue'
import SidePanelLayout from '@/components/SidePanelLayout.vue'
import { useDocument } from '@/data/document'
import { splitLeadSla } from '@/utils/pageExtensions'
import { computed } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  meta: { type: Object, required: true },
  title: { type: String, required: true },
  isReadOnly: { type: Boolean, default: false },
  /** The quick actions, getPanelQuickActions's. */
  actions: { type: Array, required: true },
  /** The saved Side Panel layout's sections with a script's; null while they load. */
  sections: { type: Array, default: null },
  /** The props a script's panel section or quick action component gets. */
  getScriptProps: { type: Function, required: true },
})

const emit = defineEmits(['run', 'setImage', 'reloadSections', 'peopleChanged'])

const { document } = useDocument(props.doctype, props.name)

const split = computed(() =>
  splitLeadSla(props.sections, document.fieldPropertyOverrides),
)
const leadSla = computed(() => split.value.leadSla)
const restSections = computed(() => split.value.rest)
</script>
