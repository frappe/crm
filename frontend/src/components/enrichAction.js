import EnrichFromWebsite from '@/components/EnrichFromWebsite.vue'
import { h, markRaw } from 'vue'

/** A record page's header Enrich button, as a script's header component; a finished run reloads the record. */
export const EnrichAction = markRaw({
  inheritAttrs: false,
  props: ['doctype', 'docname', 'doc'],
  emits: ['reload'],
  setup:
    (props, { emit }) =>
    () =>
      h(EnrichFromWebsite, {
        doctype: props.doctype,
        docname: props.docname,
        website: props.doc?.website,
        onDone: () => emit('reload'),
      }),
})
