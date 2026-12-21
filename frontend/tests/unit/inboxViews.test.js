import router from '@/router'
import {
  getInboxFilters,
  getInboxViewQuery,
  getInboxViewRoute,
  getStoredViewFilters,
  getViewFilters,
  getViewIcon,
  isViewModified,
} from '@/utils/inbox'
import { viewRoute } from '@/utils/landingPage'
import { describe, expect, it } from 'vitest'

const whatsapp = {
  name: 'Support WhatsApp',
  dt: 'CRM Inbox Item',
  route_name: 'Inbox',
  filters: '{"scope": "all", "channel": "WhatsApp", "unread": 1}',
}

describe('Inbox saved views', () => {
  it('reads Unread only from the query, only as true', () => {
    const at = (path) => getInboxFilters(router.resolve(path)).unread
    expect(at('/inbox?unread=1')).toBe(true)
    expect(at('/inbox?unread=0')).toBe(null)
    expect(at('/inbox')).toBe(null)
  })

  it('stores the Inbox query keys, without the folder or empty ones', () => {
    const filters = getInboxFilters(
      router.resolve('/inbox/snoozed?channel=Email&unread=1'),
    )
    expect(getStoredViewFilters(filters)).toEqual({
      scope: 'me',
      channel: 'Email',
      unread: 1,
    })
  })

  it('reads a view’s stored filters as the address would', () => {
    expect(getViewFilters(whatsapp)).toEqual({
      scope: 'all',
      user: null,
      channel: 'WhatsApp',
      unread: true,
    })
    expect(
      getViewFilters({ filters: { scope: 'user', channel: 'Fax' } }),
    ).toEqual({ scope: 'me', user: null, channel: null, unread: null })
  })

  it('opens a view with every key set, so a switch clears the last view’s', () => {
    expect(getInboxViewQuery(whatsapp)).toEqual({
      view: 'Support WhatsApp',
      scope: 'all',
      user: null,
      channel: 'WhatsApp',
      unread: '1',
    })
    expect(getInboxViewRoute(whatsapp)).toEqual({
      name: 'Inbox',
      query: {
        view: 'Support WhatsApp',
        scope: 'all',
        channel: 'WhatsApp',
        unread: '1',
      },
    })
  })

  it('links a pinned Inbox view to the Inbox, a standard one to the plain Inbox', () => {
    expect(viewRoute(whatsapp)).toEqual(getInboxViewRoute(whatsapp))
    expect(viewRoute({ ...whatsapp, is_standard: 1 })).toEqual({
      name: 'Inbox',
      query: {},
    })
  })

  it('is modified when a filter differs from the open view’s', () => {
    const filters = getViewFilters(whatsapp)
    expect(isViewModified(filters, whatsapp)).toBe(false)
    expect(isViewModified({ ...filters, channel: 'Email' }, whatsapp)).toBe(
      true,
    )
    expect(isViewModified(filters, null)).toBe(false)
  })

  it('shows its own icon, else its channel’s', () => {
    expect(getViewIcon({ ...whatsapp, icon: 'lucide-star' })).toBe(
      'lucide-star',
    )
    expect(getViewIcon({ filters: '{"channel": "Email"}' })).toBe('lucide-mail')
  })
})
