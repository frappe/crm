vi.mock('frappe-ui', () => ({ toast: {}, call: () => {} }))

const { postDownload } = await import('@/utils')

describe('postDownload', () => {
  it('posts the arguments and the CSRF token through a hidden form', () => {
    window.csrf_token = 'token-1'
    let posted = null
    const submit = vi
      .spyOn(HTMLFormElement.prototype, 'submit')
      .mockImplementation(function () {
        posted = {
          method: this.method.toUpperCase(),
          action: new URL(this.action).pathname,
          fields: Object.fromEntries(new FormData(this)),
        }
      })

    postDownload('frappe.desk.reportview.export_query', {
      doctype: 'CRM Deal',
      group_by: 'status',
    })

    expect(posted).toEqual({
      method: 'POST',
      action: '/api/method/frappe.desk.reportview.export_query',
      fields: {
        doctype: 'CRM Deal',
        group_by: 'status',
        csrf_token: 'token-1',
      },
    })
    expect(document.querySelector('form')).toBeNull()
    submit.mockRestore()
  })
})
