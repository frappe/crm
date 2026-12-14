import { useRecordActions } from '@/composables/recordActions'
import { useDocument } from '@/data/document'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { computed, defineComponent, watch } from 'vue'

/**
 * A record's dialog actions (composables/recordActions) for a menu outside its
 * dialog, such as a kanban card's ⋯ or a timeline row's right-click. It loads
 * the record and its script, then emits `update` with the menu options, or
 * `failed` when the record does not load; it draws nothing. `first`: items ahead of the dialog's, such as a row's Open.
 */
export default defineComponent({
  name: 'RecordActionsLoader',
  props: {
    doctype: { type: String, required: true },
    name: { type: String, required: true },
    first: { type: Array, default: () => [] },
  },
  emits: ['update', 'failed'],
  setup(props, { emit }) {
    const { document, permissions, error } = useDocument(
      props.doctype,
      props.name,
    )
    const actions = useRecordActions({
      doctype: props.doctype,
      name: props.name,
      title: getDoctypeNoun(props.doctype),
      document,
      permissions,
      hasFullPage: true,
      hasFooter: false,
      first: () => props.first,
    })
    const isReady = computed(
      () => document.doc && document.scriptsLoaded && !permissions.loading,
    )
    watch(
      () => isReady.value && actions.value.menu,
      (options) => options && emit('update', options),
      { immediate: true },
    )
    watch(
      () => error?.value,
      (failed) => failed && emit('failed'),
      { immediate: true },
    )
    return () => null
  },
})
