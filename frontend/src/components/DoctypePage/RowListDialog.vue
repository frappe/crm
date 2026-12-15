<!-- One row of a Design row list (rowLists.js), new or edited: its columns one per line, label then control. Done puts the row in the page's draft (the header's Save stores it); a required column left empty is named under it. -->
<template>
  <Dialog v-model:open="open" :title="title" size="lg">
    <div class="flex flex-col">
      <div
        v-for="each in columns"
        :key="each.key"
        class="flex min-h-10 items-center gap-3"
      >
        <span class="w-44 shrink-0 truncate text-base text-ink-gray-7">
          {{ __(each.label) }}
          <span v-if="each.required" class="text-ink-red-4">*</span>
        </span>
        <div class="flex min-w-0 flex-1 items-center">
          <Switch
            v-if="each.show === 'check'"
            :modelValue="Boolean(row[each.key])"
            :aria-label="__(each.label)"
            @update:modelValue="(on) => (row[each.key] = on ? 1 : 0)"
          />
          <Select
            v-else-if="each.show === 'select'"
            v-model="row[each.key]"
            :options="
              each.options.map((value) => ({ label: __(value), value }))
            "
            :aria-label="__(each.label)"
            size="md"
            class="w-full"
          />
          <LinkTargetInput
            v-else-if="each.show === 'doctype'"
            v-model="row[each.key]"
            :placeholder="__('Type a doctype')"
          />
          <TextInput
            v-else
            v-model="row[each.key]"
            :placeholder="each.placeholder && __(each.placeholder)"
            :aria-label="__(each.label)"
            size="md"
            class="w-full"
          />
        </div>
      </div>
      <p v-if="missing" role="alert" class="pt-1 text-p-base text-ink-red-5">
        {{ __('{0} is needed', [__(missing.label)]) }}
      </p>
    </div>
    <template #actions>
      <div class="flex justify-end gap-2">
        <Button :label="__('Cancel')" @click="open = false" />
        <Button variant="solid" :label="__('Done')" @click="done" />
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import LinkTargetInput from '@/components/CustomizeDialog/LinkTargetInput.vue'
import { Button, Dialog, Select, Switch, TextInput } from 'frappe-ui'
import { computed, reactive, ref } from 'vue'
import { ROW_LISTS, getMissingColumn } from './rowLists'

const props = defineProps({
  /** links, actions or states. */
  list: { type: String, required: true },
  /** The row as it is; a new row's empty values for Add. */
  value: { type: Object, required: true },
  isNew: { type: Boolean, default: false },
})
const emit = defineEmits(['done'])
const open = defineModel('open', { type: Boolean, default: false })

const columns = ROW_LISTS[props.list].columns
const row = reactive({ ...props.value })
const tried = ref(false)
const missing = computed(() =>
  tried.value ? getMissingColumn(props.list, row) : null,
)
const noun = __(ROW_LISTS[props.list].noun)
const title = props.isNew
  ? __('Add {0}', [noun])
  : __('Edit {0}', [ROW_LISTS[props.list].title(props.value)])

function done() {
  tried.value = true
  if (missing.value) return
  emit('done', { ...row })
  open.value = false
}
</script>
