import { describe, expect, it, vi } from 'vitest'

vi.mock('frappe-ui', () => ({}))

const {
  REGIONS,
  SCALE,
  getBoxPlace,
  getChatInset,
  getGlideStart,
  getReach,
  getRegionKey,
  getZoom,
  getSceneStyle,
  getSpot,
  getVeilStyle,
} = await import('@/components/FlowSetup/preview/previewCamera')
const {
  getLeadRows,
  getSampleRows,
  getTeam,
  getPlannedOwners,
  getPerson,
  nameOf,
} = await import('@/components/FlowSetup/preview/previewRows')

const person = (id) => ({ name: `user:${id}` })

function preview(values = {}) {
  return { leads: [], channels: [], invites: [], owners: null, ...values }
}

describe('previewCamera', () => {
  it('frames each piece in its region, rows by default', () => {
    expect(getRegionKey('website')).toBe('brand')
    expect(getRegionKey('email')).toBe('rows')
    expect(getRegionKey('form')).toBe('form')
    expect(getRegionKey('owners')).toBe('owners')
    expect(getRegionKey('unknown')).toBe('rows')
  })

  it('grows the window of a wide piece into the empty space beside the chat text', () => {
    // 1440: the 792px chat column leaves 60px each side of its 672px text
    expect(getReach('form', 792)).toBe(68)
    expect(getReach('import', 792)).toBe(68)
    expect(getReach('team', 792)).toBe(68)
    expect(getReach('email', 792)).toBe(0)
    expect(getReach('website', 792)).toBe(0)
    // 1280: 16px each side; the window still keeps 48px from the text
    expect(getReach('form', 704)).toBe(24)
    // 1200: no empty space beside the text, the pane stays at 45%
    expect(getReach('form', 660)).toBe(0)
  })

  it('ends the chat scroller where the grown window starts', () => {
    expect(getChatInset(68)).toBe(28)
    expect(getChatInset(24)).toBe(0)
    expect(getChatInset(0)).toBe(0)
  })

  it('draws a fixed-zoom region at that on-screen size', () => {
    expect(getZoom(REGIONS.form, { width: 900, height: 700 })).toBe(1)
    expect(getZoom(REGIONS.form, { width: 900, height: 700, scale: 0.5 })).toBe(
      2,
    )
  })

  it('shows the whole CRM on the welcome window, as large as the window draws it', () => {
    expect(SCALE).toBeLessThan(1)
    expect(REGIONS.overview).toEqual({ sidebar: 'open', zoom: SCALE })
  })

  it('starts the glide at the welcome window, from the start edge', () => {
    const from = { left: 144, top: 60, width: 1152, height: 800 }
    const pane = { left: 792, right: 1440, top: 120 }
    expect(getGlideStart(from, pane, false)).toEqual({ x: -648, y: -60 })
    // RTL: the box keeps its right edge, 1296 is the welcome's right edge
    expect(getGlideStart(from, pane, true)).toEqual({ x: -144, y: -60 })
  })

  it('fits the welcome window in the centred column, all four corners on screen', () => {
    // the frame pads the window by 40px: the window spans 144..1296 at 1440
    expect(getBoxPlace({ welcome: true, viewWidth: 1440 })).toEqual({
      insetInlineStart: '104px',
      top: '-40px',
      width: '1232px',
      height: 'calc(100% + 40px)',
    })
    // 64..1216 at 1280; a narrow screen keeps 24px each side
    expect(getBoxPlace({ welcome: true, viewWidth: 1280 }).width).toBe('1232px')
    expect(getBoxPlace({ welcome: true, viewWidth: 1000 })).toMatchObject({
      insetInlineStart: '-16px',
      width: '1032px',
    })
  })

  it("fills the pane under its bar, never past the pane's end", () => {
    expect(getBoxPlace({ welcome: false, viewWidth: 1440 })).toEqual({
      top: '20px',
      width: '100%',
      height: 'calc(100% - 20px)',
    })
  })

  it('fits the region into the app width', () => {
    const region = { x: 0, y: 0, w: 400, h: 200 }
    // (width - 8) / 400 = 0.75 is the tighter fit
    expect(getZoom(region, { width: 308, height: 1000 })).toBeCloseTo(0.75)
  })

  it('never shrinks text below least, never grows past most', () => {
    const narrow = getZoom(REGIONS.rows, { width: 100, height: 100 })
    expect(narrow).toBe(REGIONS.rows.least)
    const wide = getZoom(REGIONS.rows, { width: 5000, height: 5000 })
    expect(wide).toBe(1)
  })

  it('keeps the on-screen size when the frame draws smaller', () => {
    const zoom = getZoom(REGIONS.rows, {
      width: 5000,
      height: 5000,
      scale: 0.5,
    })
    expect(zoom * 0.5).toBe(1)
  })

  it("puts Flow's cursor in the region, under the camera's zoom", () => {
    const { x, y, w, h } = REGIONS.owners
    const spot = getSpot('owners', { zoom: 0.5, width: 900, height: 700 })
    expect(spot.x).toBeCloseTo((x + w * 0.85) * 0.5)
    expect(spot.y).toBeCloseTo((y + h * 0.38) * 0.5)
    // the form page has no region: the spot is in its width
    expect(getSpot('form', { zoom: 1, width: 900, height: 700 })).toEqual({
      x: 360,
      y: 280,
      flip: false,
    })
    // near the pane's right edge the pill flips left of the pointer
    expect(getSpot('form', { zoom: 1, width: 300, height: 700 }).flip).toBe(
      true,
    )
  })

  it('veils all but the region, and nothing on the form page', () => {
    const { w, h } = REGIONS.brand
    const veil = getVeilStyle('brand')
    expect(veil.left).toBe('-3008px')
    expect(veil.width).toBe(`${w + 16 + 6000}px`)
    expect(veil.height).toBe(`${h + 16 + 6000}px`)
    expect(veil.borderWidth).toBe('3000px')
    expect(getVeilStyle('form')).toBe(null)
  })

  it('scales the scene from its top left and moves only when asked', () => {
    const style = getSceneStyle(0.5, false)
    expect(style).toMatchObject({ width: '200%', transform: 'scale(0.5)' })
    expect(style.transition).toBe('none')
    expect(getSceneStyle(1, true).transition).toContain('transform')
  })
})

describe('previewRows', () => {
  it('draws no rows before anything is picked', () => {
    expect(getLeadRows(preview(), { region: 'rows', person })).toEqual([])
  })

  it('draws one draft row per picked channel', () => {
    const rows = getLeadRows(preview({ channels: ['email', 'form'] }), {
      region: 'rows',
      person,
    })
    expect(rows.map((row) => row.source)).toEqual(['Email', 'Website form'])
    expect(rows.every((row) => row.draft && row.status === 'New')).toBe(true)
  })

  it('keeps a drafted lead a draft, under the same key once saved', () => {
    const lead = { name: 'Meenal Joshi', source: 'import', draft: true }
    const [draft] = getLeadRows(preview({ leads: [lead] }), {
      region: 'import',
      person,
    })
    const [saved] = getLeadRows(
      preview({ leads: [{ ...lead, draft: false }] }),
      { region: 'import', person },
    )
    expect(draft.draft).toBe(true)
    expect(saved.draft).toBe(false)
    expect(saved.key).toBe(draft.key)
  })

  it('draws three draft rows in the owners region so the rule shows', () => {
    const rows = getLeadRows(preview(), { region: 'owners', person })
    expect(rows).toHaveLength(3)
  })

  it('shows real leads over draft rows', () => {
    const rows = getLeadRows(
      preview({
        channels: ['email'],
        leads: [{ name: 'Lena Ford', source: 'Referral', owner: 'u1' }],
      }),
      { region: 'rows', person },
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      name: 'Lena Ford',
      source: 'Referral',
      owner: { name: 'user:u1' },
      draft: false,
    })
    expect(rows[0].planned).toBeUndefined()
  })

  it('hands rows without an owner out in turns, as planned', () => {
    const owners = { mode: 'turns', users: ['a', 'b'] }
    const rows = getLeadRows(preview({ owners }), { region: 'owners', person })
    expect(rows.map((row) => row.owner.name)).toEqual([
      'user:a',
      'user:b',
      'user:a',
    ])
    expect(rows.every((row) => row.planned)).toBe(true)
  })

  it('plans one owner, or none when leads are handed out by hand', () => {
    expect(getPlannedOwners({ mode: 'one', users: ['a', 'b'] })).toEqual(['a'])
    expect(getPlannedOwners({ mode: 'hand', users: ['a'] })).toEqual([])
    expect(getPlannedOwners(null)).toEqual([])
    const rows = getLeadRows(
      preview({ owners: { mode: 'hand', users: ['a'] } }),
      { region: 'owners', person },
    )
    expect(rows.every((row) => row.owner === null)).toBe(true)
  })

  it('puts the user first in the team, then each invite once', () => {
    const me = { email: 'me@example.com', name: 'Me', image: 'me.png' }
    const team = getTeam(
      preview({
        invites: [
          { email: 'maya.rao@example.com' },
          { email: 'me@example.com' },
          { email: '' },
        ],
      }),
      me,
    )
    expect(team).toEqual([
      { key: 'me@example.com', name: 'Me', image: 'me.png' },
      { key: 'maya.rao@example.com', name: 'Maya.rao', invited: true },
    ])
  })

  it('names a loaded user by id or email, an invitee from the email', () => {
    const users = [
      { name: 'rqokdm3285', email: 'sara@example.com', user_image: 's.png' },
      { name: 'jane@acme.com', email: 'jane@acme.com', user_image: null },
    ]
    const label = (id) => `label:${id}`
    expect(getPerson('rqokdm3285', users, label)).toEqual({
      name: 'label:rqokdm3285',
      image: 's.png',
    })
    expect(getPerson('sara@example.com', users, label).name).toBe(
      'label:rqokdm3285',
    )
    expect(getPerson('jane@acme.com', users, label).name).toBe(
      'label:jane@acme.com',
    )
    expect(getPerson('maya.rao@example.com', users, label)).toEqual({
      name: 'Maya.rao',
    })
    expect(getPerson('maya@example.com', undefined, label).name).toBe('Maya')
    expect(getPerson('x1y2z3', undefined, label).name).toBe('label:x1y2z3')
  })

  it('names an invitee from the email', () => {
    expect(nameOf('sam@example.com')).toBe('Sam')
    expect(nameOf('')).toBe('')
  })

  it('draws the welcome sample CRM with owners and sources', () => {
    const rows = getSampleRows()
    expect(rows.length).toBeGreaterThan(2)
    expect(rows[0].source).toBe('Email')
    expect(rows.every((row) => row.owner.name && row.status)).toBe(true)
  })
})
