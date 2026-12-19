import { describe, expect, it } from 'vitest'
import {
  getFoundDraft,
  getNextOption,
  getSavedDraft,
  getSiteChannels,
  hasFoundAnything,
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

  it('reopens with the saved brand and nothing to tick', () => {
    const draft = getSavedDraft({
      brand_name: 'Acme',
      brand_logo: '/files/logo.png',
      favicon: null,
    })
    expect(draft).toMatchObject({ name: 'Acme', logo: '/files/logo.png' })
    expect(draft.favicon).toBe('')
    expect(draft.logoOptions).toEqual([])
    expect(getSiteChannels(draft)).toEqual([])
  })

  it('knows when a site gave nothing', () => {
    expect(hasFoundAnything(getFoundDraft({ website: 'x.example' }))).toBe(
      false,
    )
    expect(hasFoundAnything(getFoundDraft(FOUND))).toBe(true)
  })

  it('tries the next logo, round and round', () => {
    const options = ['a', 'b', 'c']
    expect(getNextOption(options, 'a')).toBe('b')
    expect(getNextOption(options, 'c')).toBe('a')
    expect(getNextOption(options, '')).toBe('a')
    expect(getNextOption([], 'a')).toBe('a')
  })
})
