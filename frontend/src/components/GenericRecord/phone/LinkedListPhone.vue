<!-- A phone record's linkedList tab: the records that link here as Connections rows, with "+ New" filling the link. -->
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
</template>

<script setup>
import ConnectionsPhone from '@/components/GenericRecord/phone/ConnectionsPhone.vue'
import { getMeta } from '@/stores/meta'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getLinkedListGroup } from '@/utils/recordPagePhone'
import { LoadingIndicator } from 'frappe-ui'
import { computed } from 'vue'

// the desktop LinkedListTab's props
const props = defineProps({
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  value: { type: String, required: true },
  /** The page's linked list for this tab, from useLinkedLists. */
  linkedList: { type: Object, required: true },
})

const { doctypeMeta } = getMeta(props.doctype)

const group = computed(() => ({
  ...getLinkedListGroup(
    props,
    props.linkedList.resource.data,
    doctypeMeta.value?.title_field,
    getDoctypeRoute,
  ),
  loadMore: props.linkedList.loadMore,
}))
</script>
