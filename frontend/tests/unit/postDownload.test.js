const toast = { error: vi.fn() }
vi.mock('frappe-ui', () => ({ toast, call: () => {} }))

const { getAttachmentName, postDownload } = await import('@/utils')

describe('postDownload', () => {
  let saved = null
  beforeEach(() => {
    window.csrf_token = 'token-1'
    URL.createObjectURL = () => 'blob:file'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
      function () {
        saved = { href: this.href, name: this.download }
      },
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
    saved = null
    toast.error.mockClear()
  })

  it('posts the arguments with the CSRF token and saves the file', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response('a,b', {
        headers: {
          'Content-Disposition': 'attachment; filename="Deals by Status.csv"',
        },
      }),
    )
    vi.stubGlobal('fetch', fetch)

    await postDownload('frappe.desk.reportview.export_query', {
      doctype: 'CRM Deal',
      group_by: 'status',
    })

    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api/method/frappe.desk.reportview.export_query')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'X-Frappe-CSRF-Token': 'token-1' })
    expect(Object.fromEntries(init.body)).toEqual({
      doctype: 'CRM Deal',
      group_by: 'status',
    })
    expect(saved).toEqual({ href: 'blob:file', name: 'Deals by Status.csv' })
    vi.unstubAllGlobals()
  })

  it('shows an error and saves nothing when the server refuses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: 403 })),
    )
    await postDownload('frappe.desk.reportview.export_query', {})
    expect(saved).toBeNull()
    expect(toast.error).toHaveBeenCalledWith('Could not download the file')
    vi.unstubAllGlobals()
  })
})

describe('getAttachmentName', () => {
  it('reads a plain or a UTF-8 file name', () => {
    expect(getAttachmentName('attachment; filename="Deals.xlsx"')).toBe(
      'Deals.xlsx',
    )
    expect(
      getAttachmentName("attachment; filename*=UTF-8''D%C3%A9als.csv"),
    ).toBe('Déals.csv')
    expect(getAttachmentName(null)).toBe('download')
  })
})
