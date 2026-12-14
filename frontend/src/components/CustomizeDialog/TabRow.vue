<!-- A form part's tab row, as the record page draws it over Details: the tabs on one line over a hairline, the open one in ink-gray-9 with a 1px line under it, a ghost plus at the end. A click opens a tab, a click on the open tab selects it (1px ring on its name), a double-click renames it in place, a right-click opens its menu, and the whole tab drags sideways (a 2px upright line marks where it lands). While a section is dragged over a tab's name, that name has the ring: the section lands at the end of that tab. With one unnamed tab the page draws no row, so here only a ghost "Add tab" sits on that line. -->
<template>
  <div
    v-if="tabs.hasRow.value"
    class="flex min-h-[45px] border-b border-outline-gray-1"
  >
    <Draggable
      :modelValue="editor.state.tabs"
      itemKey="name"
      role="tablist"
      :aria-label="__('Tabs')"
      class="customize-drop-row flex min-w-0 flex-wrap items-stretch gap-x-6"
      v-bind="drag.options"
      @start="drag.onStart"
      @unchoose="drag.onUnchoose"
      @end="drag.onEnd"
      @update:modelValue="(items) => drag.onUpdate(items)"
    >
      <template #item="{ element: tab }">
        <div
          role="tab"
          tabindex="0"
          data-drag-handle
          :data-tab-name="tab.name"
          v-bind="tabChip(tabLabel(tab))"
          :aria-selected="tab === tabs.openTab.value"
          class="relative flex h-[45px] shrink-0 items-center text-base outline-none"
          :class="[
            tab === tabs.openTab.value
              ? 'text-ink-gray-9'
              : 'text-ink-gray-5 hover:text-ink-gray-7',
            !isRenaming(tab) && 'cursor-grab active:cursor-grabbing',
          ]"
          @click.stop="tabs.click(tab)"
          @dblclick.stop="tabs.rename.start(tab)"
          @keydown.enter.self="tabs.click(tab)"
          @contextmenu="(event) => emit('context', event, tab)"
        >
          <span
            class="-mx-1.5 flex h-7 items-center rounded-4 px-1.5 leading-5"
            :class="
              isRenaming(tab)
                ? 'border border-outline-gray-4 !px-[5px]'
                : isRinged(tab) && 'ring-1 ring-outline-gray-5'
            "
          >
            <InlineName
              v-if="isRenaming(tab)"
              :label="tab.label"
              :placeholder="tabLabel(tab)"
              @save="(label) => tabs.rename.save(tab, label)"
              @cancel="tabs.rename.cancel()"
            />
            <Tooltip v-else :text="__('Drag to move')" :hoverDelay="0.6">
              <span class="whitespace-nowrap">{{ tabLabel(tab) }}</span>
            </Tooltip>
          </span>
          <span
            v-if="tab === tabs.openTab.value"
            class="absolute inset-x-0 -bottom-px h-px bg-surface-gray-9"
            aria-hidden="true"
          />
        </div>
      </template>
    </Draggable>
    <div class="ml-2 flex items-center">
      <Button
        variant="ghost"
        icon="lucide-plus"
        :tooltip="__('Add tab')"
        :aria-label="__('Add tab')"
        @click.stop="tabs.add()"
      />
    </div>
  </div>
  <div v-else class="flex h-[45px] items-center">
    <Button
      variant="ghost"
      icon-left="lucide-plus"
      :label="__('Add tab')"
      class="-ml-2 !text-ink-gray-6"
      @click.stop="tabs.add()"
    />
  </div>
</template>

<script setup>
import InlineName from '@/components/GenericRecord/customize/InlineName.vue'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { Button, Tooltip } from 'frappe-ui'
import { computed } from 'vue'
import Draggable from 'vuedraggable'
import { tabChip } from './dragChip'
import { tabLabel } from './tabMoves'

const props = defineProps({
  /** A useLayoutEditor for a form part. */
  editor: { type: Object, required: true },
  /** The name of the tab a dragged section is over. */
  dropTarget: { type: String, default: null },
})
const emit = defineEmits(['context'])

// the dialog keeps this row as it switches parts; each part has its own editor
const tabs = computed(() => props.editor.tabs)
const drag = useSortDrag((names) => tabs.value.order(names))

const isRenaming = (tab) => tabs.value.renaming.value === tab.name
const isRinged = (tab) =>
  tabs.value.selectedTab.value === tab || props.dropTarget === tab.name
</script>
