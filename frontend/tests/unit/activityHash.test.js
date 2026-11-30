import { activityHashFor, parseActivityHash } from '@/utils/activityHash'

describe('parseActivityHash', () => {
  it('reads a tab hash as both tab and anchor', () => {
    expect(parseActivityHash('#notes')).toEqual({
      tab: 'notes',
      anchor: 'notes',
    })
  })

  it('reads a timeline row hash as its own anchor', () => {
    expect(parseActivityHash('#gbp9547ldc')).toEqual({
      tab: 'gbp9547ldc',
      anchor: 'gbp9547ldc',
    })
  })

  it('splits a note hash into the notes tab and the note', () => {
    expect(parseActivityHash('#notes/gbp2a9uafp')).toEqual({
      tab: 'notes',
      anchor: 'gbp2a9uafp',
    })
  })

  it('reads an empty hash as no tab', () => {
    expect(parseActivityHash('')).toEqual({ tab: '', anchor: '' })
  })

  it('reads a settings address as no tab', () => {
    expect(parseActivityHash('#settings/brand')).toEqual({
      tab: '',
      anchor: '',
    })
    expect(parseActivityHash('#settings')).toEqual({ tab: '', anchor: '' })
  })
})

describe('activityHashFor', () => {
  it('opens a note through the notes tab', () => {
    expect(activityHashFor({ source_doctype: 'FCRM Note', hash: 'n1' })).toBe(
      '#notes/n1',
    )
  })

  it('anchors comments and emails on the timeline row', () => {
    expect(activityHashFor({ source_doctype: 'Comment', hash: 'c1' })).toBe(
      '#c1',
    )
  })
})
