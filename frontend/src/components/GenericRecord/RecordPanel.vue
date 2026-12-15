<!-- A desktop record's side panel, as desk v2 draws it: 380px wide, dragged between 320 and
     640, and collapsed to a 48px strip of quick-action icons by a click on its edge. -->
<template>
  <Resizer
    ref="resizer"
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
      <!-- empty space in the panel: Arrange page; what is in it has its own menu -->
      <ActionContextMenu v-else :groups="panelMenu">
        <div
          ref="panelBody"
          class="flex h-full min-h-0 min-w-0 grow flex-col overflow-hidden"
        >
          <!-- while the page is customized, the `customizeActions` slot takes the quick actions' place
             and the image does not change -->
          <div class="border-b">
            <RecordSummary
              :meta="meta"
              :doc="document.doc"
              :title="title"
              :subtitle="subtitle"
              :isReadOnly="isReadOnly"
              :isImageLocked="isCustomizing"
              :actions="actions"
              :getScriptProps="getScriptProps"
              @setImage="(url) => emit('setImage', url)"
              @run="(key) => emit('run', key)"
            >
              <template v-if="isCustomizing" #actions>
                <slot name="customizeActions" />
              </template>
            </RecordSummary>
          </div>
          <ScrollArea v-if="isCustomizing" class="min-h-0 flex-1">
            <slot name="customize" />
          </ScrollArea>
          <template v-else-if="sections">
            <!-- the kept-at-top sections stay above the scroll, unless they
               would take more than half the panel -->
            <div
              v-if="top.length && !isTopScrolled"
              ref="topGroup"
              class="border-b"
            >
              <RecordPanelSections v-bind="sectionsProps" :sections="top" />
            </div>
            <ScrollArea class="min-h-0 flex-1">
              <div
                v-if="top.length && isTopScrolled"
                ref="topGroup"
                class="border-b"
              >
                <RecordPanelSections v-bind="sectionsProps" :sections="top" />
              </div>
              <RecordPanelSections
                v-bind="sectionsProps"
                :sections="rest"
                :editButton="!top.some(isFieldSection)"
              />
            </ScrollArea>
          </template>
        </div>
      </ActionContextMenu>
    </template>
  </Resizer>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { groupsOf, useRecordMenu } from '@/components/ContextMenu/recordMenu'
import RecordPanelSections from '@/components/GenericRecord/RecordPanelSections.vue'
import RecordQuickActions from '@/components/GenericRecord/RecordQuickActions.vue'
import RecordSummary from '@/components/GenericRecord/RecordSummary.vue'
import Resizer from '@/components/Resizer.vue'
import { useDocument } from '@/data/document'
import { isFieldSection, splitStickySections } from '@/utils/pageExtensions'
import { useElementSize } from '@vueuse/core'
import { ScrollArea } from 'frappe-ui'
import { computed, nextTick, useTemplateRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  meta: { type: Object, required: true },
  title: { type: String, required: true },
  /** The line under the title in place of what the record is, such as a record body's. */
  subtitle: { type: String, default: '' },
  isReadOnly: { type: Boolean, default: false },
  /** The quick actions, getPanelQuickActions's. */
  actions: { type: Array, required: true },
  /** The sections the panel shows, People and SLA too, in order; null while they load. A `sticky` one is kept at the top. */
  sections: { type: Array, default: null },
  /** The props a script's panel section or quick action component gets. */
  getScriptProps: { type: Function, required: true },
  /** While the page is customized, the `customize` slot takes the sections' place and `customizeActions` the quick actions'. */
  isCustomizing: { type: Boolean, default: false },
})

const emit = defineEmits(['run', 'setImage', 'reloadSections'])

const { document } = useDocument(props.doctype, props.name)

// the sections to customize need the panel open, as a field a finder shows does
const resizer = useTemplateRef('resizer')
watch(
  () => props.isCustomizing,
  (isCustomizing) => isCustomizing && expand(),
)

async function expand() {
  if (!resizer.value?.collapsed) return
  resizer.value.toggle()
  await nextTick()
}

defineExpose({ expand })

const menu = useRecordMenu()
const panelMenu = computed(() =>
  menu.isOn() ? groupsOf([menu.arrangeItem()]) : [],
)

const split = computed(() => splitStickySections(props.sections || []))
const top = computed(() => split.value.top)
const rest = computed(() => split.value.rest)

const sectionsProps = computed(() => ({
  doctype: props.doctype,
  name: props.name,
  getScriptProps: props.getScriptProps,
  onReload: () => emit('reloadSections'),
}))

// a kept-at-top group taller than half the panel scrolls with the rest
const { height: panelHeight } = useElementSize(useTemplateRef('panelBody'))
const { height: topHeight } = useElementSize(useTemplateRef('topGroup'))
const isTopScrolled = computed(
  () => panelHeight.value > 0 && topHeight.value > panelHeight.value / 2,
)
</script>
