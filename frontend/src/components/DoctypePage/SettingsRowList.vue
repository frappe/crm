<!-- A Design row list on the Settings tab (rowLists.js): each row one line on the Settings lanes, its name, what it does, and a ⋯ menu (Edit, Hide or Show, Remove); "Add …" under the last. The whole list is one value of the page's settings draft, so undo, Save and Discard cover it. -->
<template>
  <div class="flex flex-col">
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="group/row flex min-h-10 items-center gap-4"
      :data-setting="`${list}:${index}`"
    >
      <span
        class="w-72 shrink-0 truncate text-base"
        :class="row.hidden ? 'text-ink-gray-5' : 'text-ink-gray-8'"
      >
        {{ model.title(row) }}
      </span>
      <span class="w-80 shrink-0 truncate text-base text-ink-gray-6">
        {{ model.detail(row) }}
      </span>
      <Dropdown v-if="!disabled" align="end" :options="getMenu(row, index)">
        <Button
          variant="ghost"
          icon="lucide-ellipsis"
          class="opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100 data-[state=open]:opacity-100"
          :aria-label="__('{0} menu', [model.title(row)])"
        />
      </Dropdown>
    </div>
    <p
      v-if="!rows.length"
      class="flex h-10 items-center text-base text-ink-gray-5"
    >
      {{ __('None yet') }}
    </p>
    <Button
      v-if="!disabled"
      variant="ghost"
      iconLeft="lucide-plus"
      :label="__(addLabel)"
      class="-ml-2 mt-1 self-start"
      @click="edit(null)"
    />
    <RowListDialog
      v-if="editing"
      :key="editing.key"
      v-model:open="isEditing"
      :list="list"
      :value="editing.row"
      :isNew="editing.index === null"
      @done="(row) => set(withRow(rows, row, editing.index))"
    />
  </div>
</template>

<script setup>
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { Button, Dropdown } from 'frappe-ui'
import { computed, ref } from 'vue'
import RowListDialog from './RowListDialog.vue'
import {
  ROW_LISTS,
  getNewRow,
  withHidden,
  withRow,
  withoutRow,
} from './rowLists'

const props = defineProps({
  /** links, actions or states. */
  list: { type: String, required: true },
  /** The page's settings draft (settingsDraft.js): it holds the list as one value. */
  draft: { type: Object, required: true },
  addLabel: { type: String, required: true },
  disabled: { type: Boolean, default: false },
})

const model = ROW_LISTS[props.list]
const rows = computed(() => props.draft.get(props.list) || [])
const set = (next) => props.draft.set(props.list, next)
const hasHidden = props.list !== 'states'

const editing = ref(null)
const isEditing = ref(false)
let opened = 0
function edit(index) {
  const row = index === null ? getNewRow(props.list) : rows.value[index]
  editing.value = { key: ++opened, index, row }
  isEditing.value = true
}

function getMenu(row, index) {
  return [
    {
      label: __('Edit…'),
      icon: 'lucide-pencil',
      onClick: () => afterMenuCloses(() => edit(index)),
    },
    hasHidden && {
      label: row.hidden ? __('Show') : __('Hide'),
      icon: row.hidden ? 'lucide-eye' : 'lucide-eye-off',
      onClick: () => set(withHidden(rows.value, index, !row.hidden)),
    },
    {
      label: __('Remove'),
      icon: 'lucide-trash-2',
      theme: 'red',
      onClick: () => set(withoutRow(rows.value, index)),
    },
  ].filter(Boolean)
}
</script>
