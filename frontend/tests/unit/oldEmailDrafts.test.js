import { beforeEach, describe, expect, it, vi } from 'vitest'

const { saveEmailDraft, storedEmailDraft } = vi.hoisted(() => ({
  saveEmailDraft: vi.fn(),
  storedEmailDraft: vi.fn(),
}))

vi.mock('@framework/ui/components/Composer/RecordEmail/emailStore', () => ({
  saveEmailDraft,
  storedEmailDraft,
}))

const { importOldEmailDrafts } = await import('@/composables/oldEmailDrafts')

const USER = 'jane@example.com'
const quote = { name: 'F-1', file_name: 'quote.pdf', file_url: '/f/quote.pdf' }

function oldDraft(record, content, attachments) {
  localStorage.setItem(`emailBoxContent-${USER}-${record}`, content)
  localStorage.setItem(`emailSignatureAdded-${USER}-${record}`, 'true')
  if (attachments)
    localStorage.setItem(
      `attachments-${USER}-${record}`,
      JSON.stringify(attachments),
    )
}

describe('importOldEmailDrafts', () => {
  beforeEach(() => {
    localStorage.clear()
    saveEmailDraft.mockReset()
    storedEmailDraft.mockReset()
  })

  it('moves an old draft into the writer, with its files, and removes the old keys', () => {
    oldDraft('Contact-Ada Lovelace', '<p>Hi Ada</p>', [quote])
    importOldEmailDrafts(USER)

    expect(saveEmailDraft).toHaveBeenCalledWith('Contact', 'Ada Lovelace', {
      content: '<p>Hi Ada</p>',
      attachments: [quote],
    })
    expect(localStorage.length).toBe(0)
  })

  it('keeps a hyphen in the record name', () => {
    oldDraft('ToDo-TODO-2026-0001', '<p>Done?</p>')
    importOldEmailDrafts(USER)
    expect(saveEmailDraft).toHaveBeenCalledWith('ToDo', 'TODO-2026-0001', {
      content: '<p>Done?</p>',
      attachments: [],
    })
  })

  it('leaves Lead and Deal drafts to their old writer', () => {
    oldDraft('CRM Lead-CRM-LEAD-0001', '<p>Lead</p>')
    oldDraft('CRM Deal-CRM-DEAL-0001', '<p>Deal</p>')
    importOldEmailDrafts(USER)

    expect(saveEmailDraft).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(4)
  })

  it("leaves another user's drafts alone", () => {
    localStorage.setItem('emailBoxContent-bob@example.com-Contact-Ada', 'x')
    importOldEmailDrafts(USER)
    expect(saveEmailDraft).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(1)
  })

  it('keeps a draft the writer already holds', () => {
    storedEmailDraft.mockReturnValue({ content: '<p>Newer</p>' })
    oldDraft('Contact-Ada', '<p>Older</p>')
    importOldEmailDrafts(USER)

    expect(saveEmailDraft).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })

  it('gives the comment writer the files when there is no email text', () => {
    oldDraft('Contact-Ada', '', [quote])
    importOldEmailDrafts(USER)

    expect(saveEmailDraft).not.toHaveBeenCalled()
    expect(
      JSON.parse(
        localStorage.getItem(`commentAttachments-${USER}-Contact-Ada`),
      ),
    ).toEqual([quote])
  })

  it('runs once: the next load finds nothing to import', () => {
    oldDraft('Contact-Ada', '<p>Hi Ada</p>')
    importOldEmailDrafts(USER)
    importOldEmailDrafts(USER)
    expect(saveEmailDraft).toHaveBeenCalledTimes(1)
  })
})
