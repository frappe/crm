<!-- "All properties" of one field, over the Customize dialog: every property that acts in CRM under headings in one scroll (propertyGroups.js), with a search on top that keeps the rows whose label matches. Each change goes into the Customize dialog's draft at once; Done closes, and the Customize dialog's Save saves it with the rest. A property changed since the last Save has a blue dot. Esc and an outside click close only this dialog. -->
<template>
  <Dialog v-model:open="open" bare size="xl">
    <div
      class="flex h-[min(36rem,calc(100vh-8rem))] flex-col text-ink-gray-9"
      :aria-label="__('All properties of {0}', [title])"
    >
      <header class="flex h-14 shrink-0 items-center gap-2 px-5">
        <span
          class="size-4 shrink-0 text-ink-gray-5"
          :class="typeIcon(field.fieldtype)"
          aria-hidden="true"
        />
        <Dialog.Title class="min-w-0 truncate text-xl-semibold text-ink-gray-9">
          {{ title }}
        </Dialog.Title>
        <span class="shrink-0 text-base text-ink-gray-5">
          {{ typeName(field) }}
        </span>
        <Badge
          v-if="isDirty"
          class="shrink-0"
          :label="__('Not saved')"
          variant="subtle"
          theme="amber"
        />
        <span class="flex-1" />
        <Button :label="__('Done')" @click="open = false" />
      </header>
      <div class="shrink-0 px-5 pb-2">
        <TextInput
          v-model="query"
          size="md"
          autofocus
          :placeholder="__('Search properties')"
          :aria-label="__('Search properties')"
        >
          <template #prefix>
            <span
              class="lucide-search size-4 text-ink-gray-5"
              aria-hidden="true"
            />
          </template>
        </TextInput>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        <p
          v-if="!canChange"
          class="flex h-10 items-center text-base text-ink-gray-5"
        >
          {{ __('Only a System Manager can change fields.') }}
        </p>
        <section
          v-for="(group, index) in shownGroups"
          :key="group.key"
          class="flex flex-col"
          :class="index && 'mt-3 border-t border-outline-gray-1 pt-1'"
          :aria-label="group.title"
        >
          <h3 class="flex h-10 items-center text-base-semibold text-ink-gray-8">
            {{ group.title }}
          </h3>
          <template v-for="row in group.rows" :key="row.key">
            <FieldSettingRows
              v-if="row.kind === 'settings'"
              :field="field"
              :fields="fields"
              :canChange="canChange"
              :error="error"
              :changes="changes"
              @change="change"
            />
            <PropertyRow
              v-else
              :label="row.label"
              :tooltip="row.tooltip"
              :top="row.kind === 'options'"
              :changed="isRowChanged(row, changes)"
            >
              <ConditionControl
                v-if="row.kind === 'condition'"
                :field="field"
                :kind="row.condition"
                :fields="fields"
                :statusValues="statusValues"
                :disabled="!canChange"
                @change="change"
              />
              <PropertyControl
                v-else
                :row="row"
                :field="field"
                :canChange="canChange"
                @change="change"
              />
            </PropertyRow>
          </template>
        </section>
        <div
          v-if="!shownGroups.length"
          class="flex h-10 items-center gap-1 text-base text-ink-gray-5"
        >
          {{ __('No property matches “{0}”.', [query.trim()]) }}
          <Button
            variant="ghost"
            :label="__('Clear search')"
            @click="query = ''"
          />
        </div>
      </div>
    </div>
  </Dialog>
</template>

<script setup>
import { Badge, Button, Dialog, TextInput } from 'frappe-ui'
import { computed, provide, ref, watch } from 'vue'
import ConditionControl from './ConditionControl.vue'
import { getStatusField } from './conditionPresets'
import { useStatusValues } from './conditionValues'
import FieldSettingRows from './FieldSettingRows.vue'
import { typeIcon, typeName } from './fieldTypes'
import { PROPERTY_ROWS } from './keys'
import PropertyControl from './PropertyControl.vue'
import PropertyRow from './PropertyRow.vue'
import { filterGroups, getPropertyGroups, isRowChanged } from './propertyGroups'
import { getMissingError, getMissingSetting } from './typeSettings'

const props = defineProps({
  /** The field as the Customize dialog's state holds it; a change goes out as `change` (key, value, field). */
  field: { type: Object, required: true },
  /** The doctype's fields by fieldname: what a condition or a setting can name. */
  fields: { type: Object, required: true },
  canChange: { type: Boolean, default: false },
  /** `{ isRow, isSubmittable, fieldtypes }`: which rows fit the part (getMoreRows). */
  part: { type: Object, default: () => ({}) },
  /** The field's properties changed since the last Save (useLayoutEditor's fieldChanges). */
  changes: { type: Object, default: () => ({}) },
  /** The Customize dialog has changes to save. */
  isDirty: { type: Boolean, default: false },
  /** Save stopped at this field: the setting it misses says why. */
  isSaveStopped: { type: Boolean, default: false },
})
const emit = defineEmits(['change'])
const open = defineModel({ type: Boolean, default: false })

provide(PROPERTY_ROWS, { lane: 'w-36' })

const query = ref('')
watch(open, (isOpen) => isOpen && (query.value = ''))
// a field made here has no name of its own until Save
const title = computed(
  () =>
    props.field.label ||
    (props.field.is_new ? __('Untitled field') : props.field.fieldname),
)
const groups = computed(() => getPropertyGroups(props.field, props.part))
const shownGroups = computed(() => filterGroups(groups.value, query.value))
const error = computed(() =>
  props.isSaveStopped && getMissingSetting(props.field)
    ? getMissingError(props.field)
    : '',
)
const statusValues = useStatusValues(() => getStatusField(props.fields))

const change = (key, value) => emit('change', key, value, props.field)
</script>
