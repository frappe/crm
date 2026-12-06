// @framework/ui links to frappe/ui, absent in CI; the list's field actions and the record pages open this writer.
import { defineComponent, h, reactive } from 'vue'

export const EmailComposerHost = defineComponent({
  name: 'EmailComposerHost',
  render: () => h('div'),
})
export const RecordEmailDock = defineComponent({
  name: 'RecordEmailDock',
  render: () => h('div', { 'data-email-dock': '' }),
})
export const emailWriterState = reactive({
  doctype: '',
  name: '',
  open: false,
  floating: true,
})
export const closeEmail = () => {}
export const hasEmailDraft = () => false
export const openEmail = () => {}
export const openEmailAway = () => {}
export const getEmailDraft = () => undefined
export const setEmailDraft = () => {}
export const emailDraftPreview = () => ''
