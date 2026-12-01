<!-- A phone record's linkedList tab: the records that link here as Connections rows, with "+ New" creating one as the linked doctype's list script says, with the link filled. -->
<template>
  <div
    v-if="!linkedList.resource.data && linkedList.resource.loading"
    class="grid place-items-center py-10"
  >
    <LoadingIndicator class="size-5 text-ink-gray-5" />
  </div>
  <ConnectionsPhone
    v-else
    :groups="[group]"
    @created="linkedList.resource.reload()"
  />
  <component
    :is="createDialog.component"
    v-if="createDialog.show && createDialog.component"
    v-model="createDialog.show"
    v-bind="createDialog.props"
    :defaults="createDialog.defaults"
  />
</template>

<script setup>
import ConnectionsPhone from '@/components/GenericRecord/phone/ConnectionsPhone.vue'
import { useLinkedListCreate } from '@/data/linkedList'
import { getMeta } from '@/stores/meta'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getLinkedListGroup } from '@/utils/recordPagePhone'
import { LoadingIndicator } from 'frappe-ui'
import { computed } from 'vue'

// the desktop LinkedListTab's props
const props = defineProps({
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  label: { type: String, default: '' },
  value: { type: String, required: true },
  /** The page's linked list for this tab, from useLinkedLists. */
  linkedList: { type: Object, required: true },
})

const { doctypeMeta } = getMeta(props.doctype)
// the linked doctype's list script `create`, else Quick Entry
const { create, dialog: createDialog } = useLinkedListCreate(
  props,
  props.linkedList,
)

const group = computed(() => ({
  ...getLinkedListGroup(
    props,
    props.linkedList.resource.data,
    doctypeMeta.value?.title_field,
    getDoctypeRoute,
  ),
  loadMore: props.linkedList.loadMore,
  create,
}))
</script>
