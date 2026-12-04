// @framework/ui links to frappe/ui, absent in CI.
export const storedEmailDraft = () => undefined
export const readEmailDraft = () => ({ content: '', attachments: [] })
export const saveEmailDraft = () => {}
