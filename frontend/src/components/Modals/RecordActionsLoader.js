import { useRecordActions } from '@/composables/recordActions'
import { forgetDocument, useDocument } from '@/data/document'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { computed, defineComponent, watch } from 'vue'

/**
 * A record's dialog actions (composables/recordActions) for a menu outside its
 * dialog, such as a kanban card's ⋯ or a timeline row's right-click. It loads
 * the record and its script, then emits `update` with the menu options, or
 * `failed` when the record does not load; it draws nothing. `first`: items
 * ahead of the dialog's, such as a row's Open. `keepHeaderItem`: as
 * useRecordActions. `quiet`: a failed load raises no toast, and the record is
 * dropped from the cache, so its dialog loads it afresh and says why.
 */
export default defineComponent({
  name: 'RecordActionsLoader',
  props: {
    doctype: { type: String, required: true },
    name: { type: String, required: true },
    first: { type: Array, default: () => [] },
    keepHeaderItem: { type: Function, default: () => true },
    quiet: { type: Boolean, default: false },
  },
  emits: ['update', 'failed'],
  setup(props, { emit }) {
    const { document, permissions, error } = useDocument(
      props.doctype,
      props.name,
      { toastLoadErrors: !props.quiet },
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
      keepHeaderItem: props.keepHeaderItem,
    })
    const isReady = computed(
      () => document.doc && document.scriptsLoaded && !permissions.loading,
    )
    watch(
      () => isReady.value && actions.value.menu,
      (options) => options && emit('update', options),
      { immediate: true },
    )
    // a record an earlier caller failed to load keeps its error on its resource
    watch(
      () => error?.value || document.get?.error,
      (failed) => {
        if (!failed) return
        if (props.quiet) forgetDocument(props.doctype, props.name)
        emit('failed')
      },
      { immediate: true },
    )
    return () => null
  },
})
