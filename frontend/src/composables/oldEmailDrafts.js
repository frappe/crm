import {
  saveEmailDraft,
  storedEmailDraft,
} from '@framework/ui/components/Composer/RecordEmail/emailStore'

// Lead and Deal pages still write with CommunicationArea, which reads these keys.
const OLD_WRITER_DOCTYPES = ['CRM Lead', 'CRM Deal']

/**
 * Moves the user's unsent emails that CRM's old record page writer kept
 * (`emailBoxContent-<email>-<doctype>-<name>`) into the record email writer,
 * then removes the old keys. Lead and Deal drafts stay where they are.
 */
export function importOldEmailDrafts(userEmail, storage = localStorage) {
  const prefix = `emailBoxContent-${userEmail}-`
  const keys = storageKeys(storage).filter((key) => key.startsWith(prefix))
  for (const key of keys) {
    const record = key.slice(prefix.length)
    // CRM's DocTypes have no hyphen in their names; a record name may have one
    const doctype = record.split('-')[0]
    const name = record.slice(doctype.length + 1)
    if (!name || OLD_WRITER_DOCTYPES.includes(doctype)) continue
    importDraft(storage, `${userEmail}-${record}`, doctype, name)
  }
}

// The old writer kept one attachment list for its email and comment boxes:
// it goes with the email, else to the comment writer's own list.
function importDraft(storage, suffix, doctype, name) {
  const content = storage.getItem(`emailBoxContent-${suffix}`) || ''
  const attachments = readList(storage, `attachments-${suffix}`)
  if (content) {
    if (!storedEmailDraft(doctype, name)) {
      saveEmailDraft(doctype, name, { content, attachments })
    }
  } else if (
    attachments.length &&
    !storage.getItem(`commentAttachments-${suffix}`)
  ) {
    storage.setItem(`commentAttachments-${suffix}`, JSON.stringify(attachments))
  }
  for (const key of ['emailBoxContent', 'emailSignatureAdded', 'attachments']) {
    storage.removeItem(`${key}-${suffix}`)
  }
}

function readList(storage, key) {
  try {
    const value = JSON.parse(storage.getItem(key) || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function storageKeys(storage) {
  return Array.from({ length: storage.length }, (_, index) =>
    storage.key(index),
  )
}
