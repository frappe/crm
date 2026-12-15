import { getEmailDraft, setEmailDraft } from '@framework/ui/components/Composer'

const MEDIA = 'img, video, iframe, embed, object'

/**
 * Moves the user's unsent emails that CRM's old record page writer kept
 * (`emailBoxContent-<email>-<doctype>-<name>`) into the record email writer,
 * then removes the old keys. Version 15 and 16 still write these keys, so a
 * site that upgrades brings them along.
 *
 * A key stays when it names none of `doctypes`, or more than one of them, as
 * "Follow-up-X" can. It also stays while the writer holds a draft for the
 * record, so the next load imports it once that draft is gone. `loadSignature`
 * gives the user's signature: a body of only the signature is no draft. It is
 * read only when a key can move.
 */
export async function importOldEmailDrafts(
  userEmail,
  { doctypes, loadSignature, storage = localStorage },
) {
  const prefix = `emailBoxContent-${userEmail}-`
  const records = storageKeys(storage)
    .filter((key) => key.startsWith(prefix))
    .map((key) => oldDraftRecord(key.slice(prefix.length), doctypes))
    .filter((record) => record && !getEmailDraft(record.doctype, record.name))
  if (!records.length) return
  const signature = textOf(parseBody(await loadSignature()))
  for (const record of records) {
    importDraft(storage, `${userEmail}-${record.key}`, record, signature)
  }
}

// CRM's DocType names may hold a hyphen, as record names do: a key must name exactly one DocType.
function oldDraftRecord(key, doctypes) {
  const matches = doctypes.filter(
    (doctype) =>
      key.startsWith(`${doctype}-`) && key.length > doctype.length + 1,
  )
  if (matches.length !== 1) return null
  const [doctype] = matches
  return { key, doctype, name: key.slice(doctype.length + 1) }
}

// The old writer kept one attachment list for its email and comment boxes:
// it goes with the email, else to the comment writer's own list.
function importDraft(storage, suffix, { doctype, name }, signature) {
  const content = storage.getItem(`emailBoxContent-${suffix}`) || ''
  const attachments = readFiles(storage, `attachments-${suffix}`)
  if (hasOwnBody(content, signature)) {
    setEmailDraft(doctype, name, { content, attachments })
  } else if (attachments.length) {
    addCommentFiles(storage, `commentAttachments-${suffix}`, attachments)
  }
  for (const key of ['emailBoxContent', 'emailSignatureAdded', 'attachments']) {
    storage.removeItem(`${key}-${suffix}`)
  }
}

// As the old writer's check: text other than the signature, or media in a body without text.
function hasOwnBody(content, signature) {
  const body = parseBody(content)
  const text = textOf(body)
  return text ? text !== signature : Boolean(body.querySelector(MEDIA))
}

// The comment writer may hold files already; the old ones join them. A comment
// writer already open reads its list with useStorage, which hears a write in
// this tab only through the event VueUse itself sends.
function addCommentFiles(storage, key, files) {
  const kept = readFiles(storage, key)
  const names = new Set(kept.map((file) => file.name))
  const added = files.filter((file) => !names.has(file.name))
  const newValue = JSON.stringify([...kept, ...added])
  storage.setItem(key, newValue)
  if (storage instanceof Storage) {
    window.dispatchEvent(
      new StorageEvent('storage', { key, newValue, storageArea: storage }),
    )
  }
}

function readFiles(storage, key) {
  try {
    const value = JSON.parse(storage.getItem(key) || '[]')
    return Array.isArray(value)
      ? value.filter((file) => file && typeof file === 'object')
      : []
  } catch {
    return []
  }
}

function textOf(body) {
  return body.textContent.replace(/\s+/g, '')
}

// DOMParser loads no images and runs no scripts
function parseBody(html) {
  return new DOMParser().parseFromString(html || '', 'text/html').body
}

function storageKeys(storage) {
  return Array.from({ length: storage.length }, (_, index) =>
    storage.key(index),
  )
}
