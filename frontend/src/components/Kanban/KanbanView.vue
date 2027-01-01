<template>
  <ScrollArea
    orientation="horizontal"
    class="h-full"
    viewportClass="[&>div]:flex [&>div]:h-full"
  >
    <Draggable
      v-if="columns"
      :list="columns"
      :item-key="(element) => element.column.name"
      :delay="isTouchScreenDevice() ? 200 : 0"
      class="flex sm:mx-2.5 mx-2 pb-3.5"
      @end="updateColumn"
    >
      <template #item="{ element: column, index }">
        <div
          v-if="!column.column.delete"
          class="flex flex-col gap-2.5 min-w-72 w-72 hover:bg-surface-gray-2 rounded-6 p-2.5"
          @contextmenu="openContextMenu($event, column)"
        >
          <div
            class="flex gap-2 items-center group justify-between"
            data-column-header
          >
            <div class="flex items-center text-base">
              <Popover bare>
                <template #trigger>
                  <Button
                    variant="ghost"
                    size="sm"
                    class="hover:!bg-surface-gray-2"
                  >
                    <IndicatorIcon v-bind="getDotProps(column, index)" />
                  </Button>
                </template>
                <template #default>
                  <div
                    class="flex flex-col gap-3 px-3 py-2.5 min-w-40 rounded-6 bg-surface-elevation-2 shadow-2xl ring-1 ring-black ring-opacity-5 focus:outline-none"
                  >
                    <div class="flex gap-1">
                      <Button
                        v-for="color in colors"
                        :key="color"
                        variant="ghost"
                        @click="() => (column.column.color = color)"
                      >
                        <IndicatorIcon :class="parseColor(color)" />
                      </Button>
                    </div>
                    <div class="flex flex-row-reverse">
                      <Button
                        variant="solid"
                        :label="__('Apply')"
                        @click="updateColumn"
                      />
                    </div>
                  </div>
                </template>
              </Popover>
              <div class="text-ink-gray-9">
                {{
                  options.getColumnLabel?.(column.column.name) ??
                  column.column.name
                }}
              </div>
            </div>
            <div class="flex">
              <Dropdown :options="actions(column)">
                <template #default>
                  <Button
                    class="opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto transition-opacity"
                    icon="lucide-more-horizontal"
                    variant="ghost"
                  />
                </template>
              </Dropdown>
              <Button
                icon="lucide-plus"
                variant="ghost"
                :aria-label="options.newLabel"
                @click="options.onNewClick(column)"
              />
            </div>
          </div>
          <ScrollArea
            class="min-h-0 flex-1"
            viewportClass="[&>div]:flex [&>div]:min-h-full [&>div]:flex-col [&>div]:gap-2"
          >
            <Draggable
              :list="column.data"
              group="fields"
              item-key="name"
              class="flex flex-col gap-3.5 flex-1"
              :delay="isTouchScreenDevice() ? 200 : 0"
              :data-column="column.column.name"
              @end="updateColumn"
            >
              <template #item="{ element: fields }">
                <div
                  class="group relative pt-3 px-3.5 pb-2.5 rounded-6 border bg-surface-base text-base flex flex-col text-ink-gray-9"
                  :data-name="fields.name"
                  :data-row-name="fields.name"
                >
                  <!-- covers the whole card so the actions row can hold its own buttons outside the link -->
                  <router-link
                    v-if="options.getRoute"
                    :to="options.getRoute(fields)"
                    class="absolute inset-0 rounded-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-4"
                    :aria-label="fields[titleField] || __('No Title')"
                  />
                  <!-- clicks fall through to the card link; only tooltip triggers take hover -->
                  <div
                    class="relative pointer-events-none [&_[data-slot=trigger]]:pointer-events-auto"
                  >
                    <slot
                      name="title"
                      v-bind="{ fields, titleField, itemName: fields.name }"
                    >
                      <div class="h-5 flex items-center">
                        <div v-if="fields[titleField]">
                          {{ fields[titleField] }}
                        </div>
                        <div v-else class="text-ink-gray-4">
                          {{ __('No Title') }}
                        </div>
                      </div>
                    </slot>
                  </div>
                  <div class="border-b h-px my-2.5" />

                  <div
                    class="relative pointer-events-none [&_[data-slot=trigger]]:pointer-events-auto flex flex-col gap-3.5"
                  >
                    <template v-for="value in column.fields" :key="value">
                      <slot
                        name="fields"
                        v-bind="{
                          fields,
                          fieldName: value,
                          itemName: fields.name,
                        }"
                      >
                        <div v-if="fields[value]" class="truncate">
                          {{ fields[value] }}
                        </div>
                      </slot>
                    </template>
                  </div>
                  <!-- the card's ⋯, over its top right corner: on hover, or always on touch -->
                  <div
                    v-if="$slots.menu"
                    class="absolute right-2 top-2 z-10 rounded bg-surface-base focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100"
                    :class="{ 'opacity-0': !isTouchScreenDevice() }"
                  >
                    <slot
                      name="menu"
                      v-bind="{ fields, itemName: fields.name }"
                    />
                  </div>
                  <!-- a card with nothing to count or add has no foot -->
                  <template v-if="options.hasFoot !== false">
                    <div class="border-b h-px mt-2.5 mb-2" />
                    <div
                      class="relative z-10 pointer-events-none [&_button]:pointer-events-auto"
                    >
                      <slot
                        name="actions"
                        v-bind="{ fields, itemName: fields.name }"
                      >
                        <div class="flex gap-2 items-center justify-between">
                          <div></div>
                          <Button
                            icon="lucide-plus"
                            variant="ghost"
                            @click.stop.prevent
                          />
                        </div>
                      </slot>
                    </div>
                  </template>
                </div>
              </template>
            </Draggable>
            <div
              v-if="column.column.count < column.column.all_count"
              class="flex items-center justify-center"
            >
              <Button
                :label="__('Load More')"
                @click="emit('loadMore', column.column.name)"
              />
            </div>
          </ScrollArea>
        </div>
      </template>
    </Draggable>
    <div class="shrink-0 min-w-64">
      <Combobox
        :model-value="null"
        :options="deletedColumns"
        @update:selected-option="(e) => addColumn(e)"
      >
        <template #trigger="{ open, setOpen }">
          <Button
            class="w-full mt-2.5 mb-1 mr-5"
            :label="__('Add Column')"
            iconLeft="lucide-plus"
            @click="setOpen(!open)"
          />
        </template>
        <template #footer>
          <Button
            class="w-full"
            :label="__('Reload Columns')"
            :iconLeft="RefreshIcon"
            @click="updateColumn(null, true)"
          />
        </template>
      </Combobox>
    </div>
  </ScrollArea>
  <GenericRowContextMenu
    v-if="contextMenu"
    :at="contextMenu.at"
    :options="contextMenu.options"
    @close="contextMenu = null"
  />
</template>
<script setup>
import { getKanbanColumnGroups } from '@/components/ContextMenu/listMenu'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import RefreshIcon from '@/components/Icons/RefreshIcon.vue'
import GenericRowContextMenu from '@/components/ListViews/GenericRowContextMenu.vue'
import { keepsBrowserMenu } from '@/utils/rowContextMenu'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { getStatusDotProps } from '@/composables/useRecordStatus'
import { isTouchScreenDevice, colors, parseColor } from '@/utils'
import Draggable from 'vuedraggable'
import { Combobox, Dropdown, Popover, ScrollArea } from 'frappe-ui'
import { computed, shallowRef } from 'vue'

const props = defineProps({
  options: {
    type: Object,
    default: () => ({
      getRoute: null,
      onNewClick: null,
      // false: a card has no foot (counts and actions)
      hasFoot: true,
      // a Link column shows its record's title
      getColumnLabel: null,
      // (column, index) => a column's dot colour; without it, columns with
      // no colour get one in turn
      getColumnColor: null,
      // the column's + as a menu item, such as "New Deal"
      newLabel: '',
      // (record) => a card's right-click menu options, as a list row's
      getCardMenu: null,
    }),
  },
})

const emit = defineEmits(['update', 'loadMore'])

const kanban = defineModel({ type: Object })

const titleField = computed(() => {
  return kanban.value?.data?.title_field
})

const columns = computed(() => {
  if (!kanban.value?.data?.data || kanban.value.data.view_type != 'kanban')
    return []
  let _columns = kanban.value.data.data

  let has_color = _columns.some((column) => column.column?.color)
  if (!has_color && !props.options.getColumnColor) {
    _columns.forEach((column, i) => {
      column.column['color'] = colors[i % colors.length]
    })
  }
  return _columns
})

const deletedColumns = computed(() => {
  const _columns = kanban.value?.data?.kanban_columns || []
  return _columns
    ?.filter((col) => col['delete'])
    .map((col) => {
      const label = props.options.getColumnLabel?.(col.name) ?? col.name
      return { label, value: col.name }
    })
})

function getDotProps(column, index) {
  const color = props.options.getColumnColor
    ? props.options.getColumnColor(column.column, index)
    : column.column.color
  return getStatusDotProps(color) || {}
}

function actions(column) {
  return [
    {
      group: __('Options'),
      hideLabel: true,
      options: [
        {
          label: __('Delete'),
          icon: 'lucide-trash-2',
          onClick: () => {
            column.column['delete'] = true
            updateColumn()
          },
        },
      ],
    },
  ]
}

// a card's or a column header's right-click menu at the pointer; anywhere
// else the page's menu takes it
const contextMenu = shallowRef(null)

function openContextMenu(event, column) {
  if (keepsBrowserMenu(event)) return
  const options = getContextMenuOptions(event.target, column)
  if (!options?.length) return
  event.preventDefault()
  contextMenu.value = { at: { x: event.clientX, y: event.clientY }, options }
}

function getContextMenuOptions(target, column) {
  const name = target.closest('[data-row-name]')?.dataset.rowName
  if (name) {
    const record = column.data.find((row) => String(row.name) === name)
    return record && props.options.getCardMenu?.(record)
  }
  if (!target.closest('[data-column-header]')) return null
  return menuOptions(getColumnGroups(column))
}

function getColumnGroups(column) {
  return getKanbanColumnGroups({
    newLabel: props.options.newLabel,
    onNew: props.options.onNewClick && (() => props.options.onNewClick(column)),
    actions: actions(column),
  })
}

function addColumn(e) {
  let column = columns.value.find((col) => col.column.name == e.value)
  column.column['delete'] = false
  columns.value.splice(columns.value.indexOf(column), 1)
  columns.value.push(column)
  updateColumn()
}

function updateColumn(d, fetchNewColumns = false) {
  let toColumn = d?.to?.dataset.column
  let fromColumn = d?.from?.dataset.column
  let itemName = d?.item?.dataset.name

  let _columns = []
  columns.value.forEach((col) => {
    col.column['order'] = col.data.map((d) => d.name)
    if (col.column.page_length) {
      delete col.column.page_length
    }
    _columns.push(col.column)
  })

  let data = { kanban_columns: _columns, fetchNewColumns }

  if (toColumn != fromColumn) {
    data = {
      item: itemName,
      to: toColumn,
      from: fromColumn,
      fromIndex: d?.oldIndex,
      kanban_columns: _columns,
    }
  }

  emit('update', data)
}
</script>
