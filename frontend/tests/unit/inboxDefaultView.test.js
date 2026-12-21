const defaultView = {
  name: 'Support WhatsApp',
  dt: 'CRM Inbox Item',
  route_name: 'Inbox',
  filters: '{"scope": "all", "channel": "WhatsApp"}',
  is_default: 1,
}
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({
    views: { promise: Promise.resolve(), data: [defaultView] },
    getDefaultView: (route) => (route === 'Inbox' ? defaultView : null),
  }),
}))

const { getInboxDefaultViewRedirect } = await import('@/router')

describe('Inbox default view', () => {
  const to = (query = {}, item = '') => ({
    name: 'Inbox',
    params: { folder: 'snoozed', item },
    query,
  })

  it('opens the bare Inbox on the default view, in the same folder', async () => {
    expect(await getInboxDefaultViewRedirect(to())).toEqual({
      name: 'Inbox',
      params: { folder: 'snoozed', item: '' },
      query: { view: 'Support WhatsApp', scope: 'all', channel: 'WhatsApp' },
      replace: true,
    })
  })

  it('keeps an address that asks for a list or an item', async () => {
    expect(await getInboxDefaultViewRedirect(to({ scope: 'me' }))).toBe(
      undefined,
    )
    expect(await getInboxDefaultViewRedirect(to({}, 'abc123'))).toBe(undefined)
  })
})
