<!-- A kanban card's ⋯: the record dialog's actions (composables/recordActions), a sheet
     on a phone. The record loads when the ⋯ is first hovered, focused or opened. -->
<template>
  <DropdownSheet
    :options="[...menu, ...groups]"
    :title="title"
    align="end"
    @update:open="(open) => open && (isRequested = true)"
  >
    <Button
      variant="ghost"
      icon="lucide-ellipsis"
      :size="isPhone ? 'sm' : 'md'"
      :aria-label="__('More actions')"
      @pointerenter="isRequested = true"
      @focus="isRequested = true"
    />
  </DropdownSheet>
  <RecordMenu
    v-if="isRequested"
    :doctype="doctype"
    :name="name"
    @update="(options) => (loaded = options)"
  />
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import { isPhone } from '@/composables/phone'
import { useRecordActions } from '@/composables/recordActions'
import { useDocument } from '@/data/document'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { computed, defineComponent, ref, watch } from 'vue'

defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  // the phone sheet's title
  title: { type: String, default: '' },
  // option groups after the record's actions, such as a phone card's Move to
  groups: { type: Array, default: () => [] },
})

const isRequested = ref(false)
const loaded = ref(null)
const menu = computed(
  () =>
    loaded.value || [
      {
        group: '',
        hideLabel: true,
        options: [{ label: __('Loading…'), disabled: true }],
      },
    ],
)

// the record's actions once it and its script have loaded; it draws nothing
const RecordMenu = defineComponent({
  props: {
    doctype: { type: String, required: true },
    name: { type: String, required: true },
  },
  emits: ['update'],
  setup(props, { emit }) {
    const { document, permissions } = useDocument(props.doctype, props.name)
    const actions = useRecordActions({
      doctype: props.doctype,
      name: props.name,
      title: getDoctypeNoun(props.doctype),
      document,
      permissions,
      hasFullPage: true,
      hasFooter: false,
    })
    const isReady = computed(
      () => document.doc && document.scriptsLoaded && !permissions.loading,
    )
    watch(
      () => isReady.value && actions.value.menu,
      (options) => options && emit('update', options),
      { immediate: true },
    )
    return () => null
  },
})
</script>
