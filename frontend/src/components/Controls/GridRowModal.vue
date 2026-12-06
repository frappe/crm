<!-- A grid row's editor sheet on a phone (GridCardsPhone). Elsewhere the field kit's grid
     opens its own row dialog. -->
<template>
  <BottomSheet v-model:open="show" :title="__('Editing Row {0}', [index + 1])">
    <div class="flex flex-col gap-4 px-4 pb-8">
      <FieldLayout
        v-if="tabs.data"
        :tabs="tabs.data"
        :data="data"
        :doctype="doctype"
        :isGridRow="true"
      />
      <div class="flex gap-2 pt-2">
        <Button
          v-if="canDelete"
          size="lg"
          theme="red"
          variant="subtle"
          icon="lucide-trash-2"
          :aria-label="__('Delete row')"
          @click="emit('delete')"
        />
        <Button
          class="flex-1"
          size="lg"
          variant="solid"
          :label="__('Done')"
          @click="show = false"
        />
      </div>
    </div>
  </BottomSheet>
</template>

<script setup>
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import { isPhone, providePhonePickers, useBackClose } from '@/composables/phone'
import { BottomSheet, createResource } from 'frappe-ui'
import { provide } from 'vue'

const props = defineProps({
  index: { type: Number, default: 0 },
  data: { type: Object, default: () => ({}) },
  doctype: { type: String, default: '' },
  parentDoctype: { type: String, default: '' },
  parentFieldname: { type: String, default: '' },
  /** The phone sheet offers Delete row. */
  canDelete: { type: Boolean, default: false },
})

const emit = defineEmits(['delete'])

provide('parentFieldname', props.parentFieldname)
providePhonePickers()

const show = defineModel({ type: Boolean })

useBackClose(
  () => isPhone.value && show.value,
  () => (show.value = false),
)

const tabs = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
  cache: ['Grid Row', props.doctype, props.parentDoctype],
  params: {
    doctype: props.doctype,
    type: 'Grid Row',
    parent_doctype: props.parentDoctype,
  },
  auto: true,
})
</script>
