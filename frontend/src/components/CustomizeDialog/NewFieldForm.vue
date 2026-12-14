<!-- The right panel's New field: Label and Type, then what the type needs before the field is made (a Select's options and "Starts empty", a Link's record type). The field becomes a Custom Field on Save. -->
<template>
  <form class="flex flex-col" @submit.prevent="create">
    <PanelHeader :title="__('New field')" @back="emit('back')" />
    <PropertyRow :label="__('Label')">
      <TextInput
        ref="labelInput"
        v-model="draft.label"
        size="md"
        class="w-full"
        :placeholder="__('Field label')"
      />
    </PropertyRow>
    <PropertyRow :label="__('Type')">
      <Select
        v-model="draft.fieldtype"
        size="md"
        class="w-full"
        :options="typeOptions"
      />
    </PropertyRow>
    <template v-if="draft.fieldtype === 'Select'">
      <PropertyRow :label="__('Options')" top>
        <OptionRows v-model="draft.options" />
      </PropertyRow>
      <PropertyRow :label="__('Starts empty')">
        <Switch v-model="draft.startsEmpty" />
      </PropertyRow>
    </template>
    <PropertyRow v-if="draft.fieldtype === 'Link'" :label="__('Links to')">
      <LinkTargetInput v-model="draft.linksTo" />
    </PropertyRow>
    <div class="flex h-12 items-center justify-end">
      <Button
        type="submit"
        variant="subtle"
        :label="__('Add to {0}', [partLabel])"
        :disabled="!isReady"
      />
    </div>
  </form>
</template>

<script setup>
import { Button, Select, Switch, TextInput } from 'frappe-ui'
import { computed, onMounted, reactive, ref } from 'vue'
import LinkTargetInput from './LinkTargetInput.vue'
import OptionRows from './OptionRows.vue'
import PanelHeader from './PanelHeader.vue'
import PropertyRow from './PropertyRow.vue'

const props = defineProps({
  partLabel: { type: String, required: true },
  /** The types a new field can have here. */
  fieldtypes: { type: Array, required: true },
})
const emit = defineEmits(['back', 'create'])

const draft = reactive({
  label: '',
  fieldtype: 'Data',
  options: [],
  startsEmpty: true,
  linksTo: '',
})
const typeOptions = computed(() =>
  props.fieldtypes.map((type) => ({ label: __(type), value: type })),
)
const isReady = computed(() => {
  if (!draft.label.trim()) return false
  if (draft.fieldtype === 'Select') return draft.options.some((o) => o.trim())
  if (draft.fieldtype === 'Link') return Boolean(draft.linksTo)
  return true
})

// Frappe gives a new record a Select's first option unless the options start with a blank line
function getOptions() {
  if (draft.fieldtype === 'Link') return draft.linksTo
  if (draft.fieldtype !== 'Select') return ''
  const options = draft.options.map((o) => o.trim()).filter(Boolean)
  return (draft.startsEmpty ? ['', ...options] : options).join('\n')
}

function create() {
  if (!isReady.value) return
  emit('create', {
    label: draft.label.trim(),
    fieldtype: draft.fieldtype,
    options: getOptions(),
  })
}

const labelInput = ref(null)
onMounted(() => labelInput.value?.focus?.())
</script>
