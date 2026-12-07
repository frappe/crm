import EnrichFromWebsite from '@/components/EnrichFromWebsite.vue'
import { h, markRaw, shallowReactive } from 'vue'

// the Enrich button drawn for each record, so its palette commands run it
const buttons = shallowReactive(new Map())

/** A record page's header Enrich button, as a script's header component; a finished run reloads the record. */
export const EnrichAction = markRaw({
  inheritAttrs: false,
  props: ['doctype', 'docname', 'doc'],
  emits: ['reload'],
  setup(props, { emit }) {
    const key = `${props.doctype}:${props.docname}`
    const register = (button) =>
      button ? buttons.set(key, button) : buttons.delete(key)
    return () =>
      h(EnrichFromWebsite, {
        ref: register,
        doctype: props.doctype,
        docname: props.docname,
        website: props.doc?.website,
        onDone: () => emit('reload'),
      })
  },
})

/**
 * The Enrich header item's palette commands: Enrich from website, greyed
 * while the record has no website or a run is going, and Undo enrichment
 * after a run. None where the page draws no Enrich button, as on a phone.
 */
export function getEnrichCommands({ doctype, docname }) {
  const button = buttons.get(`${doctype}:${docname}`)
  if (!button) return []
  const reason = getEnrichOffReason(button)
  return [
    {
      label: __('Enrich from website'),
      icon: 'lucide-zap',
      keywords: 'fill fields company data',
      disabled: Boolean(reason),
      note: reason,
      run: button.enrich,
    },
    button.canUndo &&
      !button.running && {
        label: __('Undo enrichment'),
        icon: 'lucide-undo-2',
        run: button.confirmUndo,
      },
  ].filter(Boolean)
}

function getEnrichOffReason(button) {
  if (!button.hasWebsite) return __('Add website to auto enrich')
  if (button.running) return __('Enriching…')
  return button.undoing ? __('Undoing…') : ''
}
