<!-- The side panel's sections in Arrange page mode, as the page draws them: each moved in by its grip's width and dragged by the grip. A click on the grip, the ⋯ on hover or a right-click opens its menu (Move up, Move down, Starts collapsed, Hide). A section that starts collapsed draws closed and says so. A section keeps its height while one drags. A section this record does not show is its title alone, in a dashed outline on the section lanes that says when it shows. "+ Add section" ends the list. -->
<template>
  <div
    class="flex flex-col"
    :class="list.isLocked && '[&_[data-drag-handle]]:opacity-40'"
    :inert="list.isLocked || undefined"
  >
    <Draggable
      :modelValue="list.placed"
      itemKey="name"
      :disabled="list.isOrderCode"
      v-bind="drag.options"
      @start="drag.onStart"
      @end="drag.onEnd"
      @update:modelValue="drag.onUpdate"
    >
      <template #item="{ element: item }">
        <div
          class="group relative isolate border-t first:border-t-0 before:absolute before:inset-x-1.5 before:top-[5px] before:-z-10 before:h-8 before:rounded-4 before:transition-colors before:duration-500 before:content-['']"
          :class="list.lit.includes(item.name) && 'before:bg-surface-blue-2'"
          :data-section="item.name"
          @contextmenu.prevent="menuFor = item.name"
        >
          <!-- the grip's icon sits where a plain grip would, 6px in -->
          <Button
            data-drag-handle
            variant="ghost"
            size="xs"
            icon="lucide-grip-vertical"
            class="absolute left-0.5 top-[9px] z-[2] cursor-grab"
            :label="__('{0}: drag to move, click for options', [item.label])"
            :tooltip="getGripTooltip(list)"
            @click="menuFor = item.name"
          />
          <div class="absolute right-3 top-[9px] z-[2] flex items-center gap-2">
            <span
              v-if="list.collapsed[item.name]"
              class="text-sm text-ink-gray-5"
            >
              {{ __('Starts collapsed') }}
            </span>
            <ItemMenu
              :list="list"
              :item="item"
              direction="column"
              :open="menuFor === item.name"
              buttonClass="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
              @update:open="(open) => (menuFor = open ? item.name : null)"
            />
          </div>
          <Tooltip
            v-if="!sections[item.name]"
            :text="item.reason"
            placement="left"
          >
            <div
              class="my-1.5 ml-[21px] mr-4 flex h-[30px] items-center rounded-4 border border-dashed border-outline-gray-3 pl-1.5 text-base text-ink-gray-5"
            >
              {{ item.label }}
            </div>
          </Tooltip>
          <div v-else class="pl-3" inert>
            <p
              v-if="item.name === 'sla'"
              class="px-4 pt-3 text-sm text-ink-gray-5"
            >
              {{ item.label }}
            </p>
            <SidePanelLayout
              :key="`${item.name}:${list.collapsed[item.name]}`"
              :sections="[getSection(item)]"
              :doctype="doctype"
              :docname="docname"
              preview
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
    </Draggable>
    <div class="border-t px-2 py-2">
      <HiddenItemsMenu
        :list="list"
        :label="__('Add section')"
        :emptyTooltip="__('No section is hidden')"
        align="start"
      />
    </div>
  </div>
</template>

<script setup>
import HiddenItemsMenu from '@/components/GenericRecord/customize/HiddenItemsMenu.vue'
import ItemMenu from '@/components/GenericRecord/customize/ItemMenu.vue'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import SidePanelLayout from '@/components/SidePanelLayout.vue'
import { getGripTooltip } from '@/components/GenericRecord/customize/pageItems'
import { Button, Tooltip } from 'frappe-ui'
import { ref } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The side panel sections, a LayoutList. */
  list: { type: Object, required: true },
  /** The sections this record shows, by name, as the panel draws them. */
  sections: { type: Object, required: true },
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  /** The props a script's section component gets. */
  getScriptProps: { type: Function, required: true },
})

const drag = useSortDrag((names) => props.list.move(names))
const menuFor = ref(null)

// a section draws open or closed as it would start
function getSection(item) {
  const section = props.sections[item.name]
  if (!(item.name in props.list.collapsed)) return section
  const opened = !props.list.collapsed[item.name]
  return {
    ...section,
    opened,
    props: section.linkedList
      ? { ...section.props, startsOpen: opened }
      : section.props,
  }
}
</script>
