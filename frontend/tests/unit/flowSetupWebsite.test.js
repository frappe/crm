import { describe, expect, it } from 'vitest'
import {
  getFoundDraft,
  getNextOption,
  getSavedDraft,
  getSiteChannels,
  getWebsiteDomain,
  hasFoundAnything,
  isTickedFromSite,
  rememberSiteChannels,
} from '@/components/FlowSetup/website'

const FOUND = {
  website: 'https://acme.example',
  brand_name: 'Acme',
  brand_logo: 'https://acme.example/logo.png',
  favicon: 'https://acme.example/favicon.ico',
  logo_options: [
    'https://acme.example/logo.png',
    'https://acme.example/og.png',
  ],
  emails: ['hello@acme.example', 'sales@acme.example'],
  contact_url: 'https://acme.example/contact',
}

describe('Flow setup website piece', () => {
  it('drafts what the site showed, the favicon first among icons', () => {
    const draft = getFoundDraft(FOUND)
    expect(draft).toMatchObject({
      name: 'Acme',
      logo: FOUND.brand_logo,
      email: 'hello@acme.example',
      contactUrl: FOUND.contact_url,
    })
    expect(draft.faviconOptions).toEqual([FOUND.favicon, ...FOUND.logo_options])
  })

  it('ticks Email for a support email and Website form for a contact page', () => {
    const draft = getFoundDraft(FOUND)
    expect(getSiteChannels(draft)).toEqual(['email', 'form'])
    expect(getSiteChannels({ ...draft, email: ' ', contactUrl: '' })).toEqual(
      [],
    )
    expect(getSiteChannels({ ...draft, email: '' })).toEqual(['form'])
  })

  it('keeps a saved logo the site does not have, since "" removes it', () => {
    const saved = { name: 'Acme Ltd', logo: '/files/logo.png', favicon: '' }
    const draft = getFoundDraft(
      { website: 'acme.example', brand_name: 'Acme' },
      saved,
    )
    expect(draft).toMatchObject({
      name: 'Acme',
      logo: '/files/logo.png',
      favicon: '',
    })
  })

  it('reopens with the saved brand and nothing to tick', () => {
    const draft = getSavedDraft({
      name: 'Acme',
      logo: '/files/logo.png',
      favicon: '',
    })
    expect(draft).toMatchObject({
      name: 'Acme',
      logo: '/files/logo.png',
      favicon: '',
    })
    expect(draft.logoOptions).toEqual([])
    expect(getSiteChannels(draft)).toEqual([])
  })

  it('knows when a site gave nothing, whatever was saved before', () => {
    expect(hasFoundAnything({ website: 'x.example', notes: ['empty'] })).toBe(
      false,
    )
    expect(hasFoundAnything({ emails: ['a@x.example'] })).toBe(true)
    expect(hasFoundAnything(FOUND)).toBe(true)
  })

  it("says ticked from the website only while the ticks are the site's", () => {
    const setup = {}
    expect(isTickedFromSite(setup, ['email'])).toBe(false)
    rememberSiteChannels(setup, ['email', 'form'])
    expect(isTickedFromSite(setup, ['form', 'email'])).toBe(true)
    expect(isTickedFromSite(setup, ['email'])).toBe(false)
    expect(isTickedFromSite(setup, ['email', 'form', 'import'])).toBe(false)
    expect(isTickedFromSite({}, ['email', 'form'])).toBe(false)
  })

  it('gives the confirmed site as a domain, for the form piece to embed on', () => {
    expect(getFoundDraft(FOUND).website).toBe('acme.example')
    expect(getWebsiteDomain('https://www.erpnext.com/about')).toBe(
      'erpnext.com',
    )
    expect(getWebsiteDomain('erpnext.com')).toBe('erpnext.com')
    expect(getWebsiteDomain(' www.acme.example/ ')).toBe('acme.example')
    expect(getWebsiteDomain('')).toBe('')
  })

  it('tries the next logo, round and round', () => {
    const options = ['a', 'b', 'c']
    expect(getNextOption(options, 'a')).toBe('b')
    expect(getNextOption(options, 'c')).toBe('a')
    expect(getNextOption(options, '')).toBe('a')
    expect(getNextOption([], 'a')).toBe('a')
  })
})
