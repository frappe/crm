<!-- The right panel at rest: a search line and this doctype's fields that are not in the part. A click adds a field (to the shortest column of the first section, selected); its ⋯ and a right-click add it to a chosen section. New field and New section end the list. -->
<template>
  <div class="flex flex-col">
    <div class="flex h-12 items-center text-lg-semibold text-ink-gray-9">
      {{ __('Fields to add') }}
    </div>
    <TextInput
      v-model="query"
      size="md"
      :placeholder="__('Search {0} fields', [doctypeLabel])"
    >
      <template #prefix>
        <span class="lucide-search size-4 text-ink-gray-5" aria-hidden="true" />
      </template>
    </TextInput>
    <ContextMenu :options="menuField ? rowMenu(menuField) : []">
      <div class="mt-2 flex flex-col">
        <div
          v-for="field in shown"
          :key="field.fieldname"
          class="group/row -mx-2 flex h-9 cursor-pointer items-center gap-2 rounded-4 pl-2 pr-1 hover:bg-surface-gray-1"
          @click="emit('add', field.fieldname)"
          @contextmenu="menuField = field.fieldname"
        >
          <span class="min-w-0 flex-1 truncate text-base text-ink-gray-9">
            {{ field.label || field.fieldname }}
          </span>
          <span
            class="shrink-0 pr-1 text-base text-ink-gray-5 group-hover/row:hidden"
          >
            {{ field.fieldtype }}
          </span>
          <span class="hidden group-hover/row:block" @click.stop>
            <Dropdown :options="rowMenu(field.fieldname)">
              <Button
                variant="ghost"
                size="sm"
                icon="lucide-ellipsis"
                :aria-label="__('{0} menu', [field.label])"
              />
            </Dropdown>
          </span>
        </div>
        <div
          v-if="!shown.length"
          class="flex h-9 items-center text-base text-ink-gray-5"
        >
          {{
            query
              ? __('No field matches “{0}”', [query])
              : __('Every field is in {0}', [partLabel])
          }}
        </div>
      </div>
    </ContextMenu>
    <div class="-ml-2 mt-1 flex flex-col items-start">
      <Button
        v-if="canCreate"
        variant="ghost"
        icon-left="lucide-plus"
        :label="__('New field')"
        @click="emit('newField')"
      />
      <Button
        variant="ghost"
        icon-left="lucide-plus"
        :label="__('New section')"
        @click="emit('newSection')"
      />
    </div>
  </div>
</template>

<script setup>
import { Button, ContextMenu, Dropdown, TextInput } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  fields: { type: Array, required: true },
  doctypeLabel: { type: String, required: true },
  partLabel: { type: String, required: true },
  /** A row's menu, by fieldname: one Add item per section. */
  rowMenu: { type: Function, required: true },
  canCreate: { type: Boolean, default: false },
})
const emit = defineEmits(['add', 'newField', 'newSection'])

const query = ref('')
const menuField = ref(null)
const shown = computed(() => {
  const text = query.value.trim().toLowerCase()
  return props.fields.filter(
    (field) =>
      !text ||
      (field.label || '').toLowerCase().includes(text) ||
      field.fieldname.includes(text),
  )
})
</script>
