import { beforeEach, describe, expect, it, vi } from 'vitest'

const { setEmailDraft, getEmailDraft } = vi.hoisted(() => ({
  setEmailDraft: vi.fn(),
  getEmailDraft: vi.fn(),
}))

vi.mock('@framework/ui/components/Composer', () => ({
  setEmailDraft,
  getEmailDraft,
}))

const { importOldEmailDrafts } = await import('@/composables/oldEmailDrafts')

const USER = 'jane@example.com'
const DOCTYPES = ['Contact', 'ToDo', 'CRM Lead', 'CRM Deal']
const SIGNATURE = '<br><p class="signature">Regards,<br>Jane</p>'
const quote = { name: 'F-1', file_name: 'quote.pdf', file_url: '/f/quote.pdf' }
const terms = { name: 'F-2', file_name: 'terms.pdf', file_url: '/f/terms.pdf' }

let loadSignature

function oldDraft(record, content, attachments) {
  localStorage.setItem(`emailBoxContent-${USER}-${record}`, content)
  localStorage.setItem(`emailSignatureAdded-${USER}-${record}`, 'true')
  if (attachments)
    localStorage.setItem(
      `attachments-${USER}-${record}`,
      JSON.stringify(attachments),
    )
}

function runImport(doctypes = DOCTYPES) {
  return importOldEmailDrafts(USER, { doctypes, loadSignature })
}

const commentFiles = (record) =>
  JSON.parse(localStorage.getItem(`commentAttachments-${USER}-${record}`))

describe('importOldEmailDrafts', () => {
  beforeEach(() => {
    localStorage.clear()
    setEmailDraft.mockReset()
    getEmailDraft.mockReset()
    loadSignature = vi.fn().mockResolvedValue(SIGNATURE)
  })

  it('moves an old draft into the writer, with its files, and removes the old keys', async () => {
    oldDraft('Contact-Ada Lovelace', '<p>Hi Ada</p>', [quote])
    await runImport()

    expect(setEmailDraft).toHaveBeenCalledWith('Contact', 'Ada Lovelace', {
      content: '<p>Hi Ada</p>',
      attachments: [quote],
    })
    expect(localStorage.length).toBe(0)
  })

  it('keeps a hyphen in the record name', async () => {
    oldDraft('ToDo-TODO-2026-0001', '<p>Done?</p>')
    await runImport()
    expect(setEmailDraft).toHaveBeenCalledWith('ToDo', 'TODO-2026-0001', {
      content: '<p>Done?</p>',
      attachments: [],
    })
  })

  it('finds a DocType with a hyphen in its name', async () => {
    oldDraft('Follow-up-FU-0001', '<p>Next call?</p>')
    await runImport([...DOCTYPES, 'Follow-up'])
    expect(setEmailDraft).toHaveBeenCalledWith('Follow-up', 'FU-0001', {
      content: '<p>Next call?</p>',
      attachments: [],
    })
  })

  it('leaves a key that names no known DocType, or two of them', async () => {
    oldDraft('Unknown-X-1', '<p>Hi</p>')
    oldDraft('Follow-up-FU-0001', '<p>Next call?</p>')
    await runImport([...DOCTYPES, 'Follow', 'Follow-up'])

    expect(setEmailDraft).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(4)
  })

  it('drops a draft of only the signature, as the old writer saved it', async () => {
    oldDraft('Contact-Ada', SIGNATURE)
    oldDraft('ToDo-T-1', '<p></p><p>Regards,</p><p>Jane</p>')
    await runImport()

    expect(setEmailDraft).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })

  it('moves a draft with text over the signature', async () => {
    oldDraft('Contact-Ada', `<p>Hi Ada</p>${SIGNATURE}`)
    await runImport()
    expect(setEmailDraft).toHaveBeenCalledTimes(1)
  })

  it('moves a draft of only an image', async () => {
    oldDraft('Contact-Ada', '<p><img src="/files/chart.png"></p>')
    await runImport()
    expect(setEmailDraft).toHaveBeenCalledTimes(1)
  })

  it('reads the signature only when a key can move', async () => {
    await runImport()
    oldDraft('Unknown-X-1', '<p>Hi</p>')
    await runImport()
    expect(loadSignature).not.toHaveBeenCalled()
  })

  it('leaves the keys when the signature cannot be read', async () => {
    loadSignature.mockRejectedValue(new Error('offline'))
    oldDraft('Contact-Ada', '<p>Hi Ada</p>')

    await expect(runImport()).rejects.toThrow('offline')
    expect(localStorage.length).toBe(2)
  })

  it('moves Lead and Deal drafts, which the generic record page now writes', async () => {
    oldDraft('CRM Lead-CRM-LEAD-0001', '<p>Lead</p>')
    oldDraft('CRM Deal-CRM-DEAL-0001', '<p>Deal</p>', [quote])
    await runImport()

    expect(setEmailDraft).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-0001', {
      content: '<p>Lead</p>',
      attachments: [],
    })
    expect(setEmailDraft).toHaveBeenCalledWith('CRM Deal', 'CRM-DEAL-0001', {
      content: '<p>Deal</p>',
      attachments: [quote],
    })
    expect(localStorage.length).toBe(0)
  })

  it("leaves another user's drafts alone", async () => {
    localStorage.setItem('emailBoxContent-bob@example.com-Contact-Ada', 'x')
    await runImport()
    expect(setEmailDraft).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(1)
  })

  it('keeps the old draft and its files while the writer holds a draft', async () => {
    getEmailDraft.mockReturnValue({ content: '<p>Newer</p>' })
    oldDraft('Contact-Ada', '<p>Older</p>', [quote])
    await runImport()

    expect(setEmailDraft).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(3)

    getEmailDraft.mockReturnValue(undefined)
    await runImport()
    expect(setEmailDraft).toHaveBeenCalledWith('Contact', 'Ada', {
      content: '<p>Older</p>',
      attachments: [quote],
    })
  })

  it('gives the comment writer the files when there is no email text', async () => {
    oldDraft('Contact-Ada', '', [quote])
    await runImport()

    expect(setEmailDraft).not.toHaveBeenCalled()
    expect(commentFiles('Contact-Ada')).toEqual([quote])
  })

  it('updates a comment writer that is already open', async () => {
    const key = `commentAttachments-${USER}-CRM Lead-CRM-LEAD-0001`
    const heard = vi.fn()
    window.addEventListener('storage', heard)
    oldDraft('CRM Lead-CRM-LEAD-0001', '', [quote])
    await runImport()
    window.removeEventListener('storage', heard)

    const [event] = heard.mock.calls.at(-1)
    expect(event.key).toBe(key)
    expect(event.storageArea).toBe(localStorage)
    expect(JSON.parse(event.newValue)).toEqual([quote])
  })

  it("adds the files to the comment writer's list, empty or not", async () => {
    localStorage.setItem(`commentAttachments-${USER}-Contact-Ada`, '[]')
    localStorage.setItem(
      `commentAttachments-${USER}-ToDo-T-1`,
      JSON.stringify([terms]),
    )
    oldDraft('Contact-Ada', SIGNATURE, [quote])
    oldDraft('ToDo-T-1', '', [quote, terms])
    await runImport()

    expect(commentFiles('Contact-Ada')).toEqual([quote])
    expect(commentFiles('ToDo-T-1')).toEqual([terms, quote])
  })

  it('skips attachment items that are not objects', async () => {
    oldDraft('Contact-Ada', '<p>Hi</p>', [quote, 'F-9', null])
    await runImport()
    expect(setEmailDraft).toHaveBeenCalledWith('Contact', 'Ada', {
      content: '<p>Hi</p>',
      attachments: [quote],
    })
  })

  it('runs once: the next load finds nothing to import', async () => {
    oldDraft('Contact-Ada', '<p>Hi Ada</p>')
    await runImport()
    await runImport()
    expect(setEmailDraft).toHaveBeenCalledTimes(1)
  })
})
