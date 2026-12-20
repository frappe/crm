import { describe, expect, it, vi } from 'vitest'

vi.mock('frappe-ui', () => ({}))

const {
  CHAT_SHARE,
  REGIONS,
  getAppWidth,
  getBoxPlace,
  getChatInset,
  getClearWidth,
  getFormZoom,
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
    expect(getReach('pipeline', 792)).toBe(68)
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
    expect(getZoom(REGIONS.form, { clear: 900, height: 700 })).toBe(1)
    expect(getZoom(REGIONS.form, { clear: 900, height: 700, scale: 0.5 })).toBe(
      2,
    )
  })

  it('shows the whole CRM on the welcome window at 1:1', () => {
    expect(REGIONS.overview).toEqual({ sidebar: 'open', zoom: 1 })
  })

  it('centres the welcome window: it ends inside the screen and runs off the bottom', () => {
    // the window spans the centred column, 144 to 1296 at 1440, after the frame's 40px start padding
    expect(
      getBoxPlace({ welcome: true, viewWidth: 1440, viewHeight: 900 }),
    ).toEqual({ left: 104, top: -40, width: 1192, height: '852px' })
    // a narrow screen keeps 24px on both sides
    expect(
      getBoxPlace({ welcome: true, viewWidth: 1000, viewHeight: 800 }),
    ).toMatchObject({ left: -16, width: 992 })
  })

  it("draws the pane's window from the welcome's left edge off the screen's right edge", () => {
    const pane = getBoxPlace({
      welcome: false,
      viewWidth: 1440,
      viewHeight: 900,
    })
    expect(pane).toEqual({
      left: 0,
      top: 20,
      width: 1336,
      height: 'calc(100% - 20px)',
    })
    // a wide piece's pane starts 68px further left and still runs off the edge
    const paneStart = 1440 * CHAT_SHARE - getReach('form', 1440 * CHAT_SHARE)
    expect(paneStart + pane.width).toBeGreaterThan(1440)
  })

  it("starts the pane's glide at the welcome window's place, by its start edge", () => {
    const from = { left: 104, top: 412, width: 1192 }
    const rect = { left: 752, right: 2088, top: 68 }
    expect(getGlideStart(from, rect, false)).toEqual({ x: -648, y: 344 })
    // RTL: the box keeps its right edge as it widens
    expect(getGlideStart(from, rect, true)).toEqual({ x: -792, y: 344 })
  })

  it('lays the app out about 23% wider than the window, so it shows at 1:1', () => {
    // the window is the box less the frame's 40px start padding
    expect(getAppWidth(1336)).toBe(1590)
    expect(getAppWidth(1336) / 1296).toBeCloseTo(0.92 / 0.75)
  })

  it('ends the clear part at the right fade, and grows it with the reach', () => {
    // 1440: the pane is 648px; less the frame's padding and the 80px fade
    expect(getClearWidth({ rootWidth: 648, boxLeft: 0, scale: 1 })).toBe(528)
    expect(getClearWidth({ rootWidth: 648 + 68, boxLeft: 0, scale: 1 })).toBe(
      596,
    )
    expect(getClearWidth({ rootWidth: 648, boxLeft: 0, scale: 0.5 })).toBe(1056)
  })

  it('fits the region into the clear part of the window', () => {
    const region = { x: 0, y: 0, w: 400, h: 200 }
    // (clear - 8) / 400 = 0.75 is the tighter fit
    expect(getZoom(region, { clear: 308, height: 1000 })).toBeCloseTo(0.75)
  })

  it('never shrinks text below least, never grows past most', () => {
    const narrow = getZoom(REGIONS.rows, { clear: 100, height: 100 })
    expect(narrow).toBe(REGIONS.rows.least)
    const wide = getZoom(REGIONS.rows, { clear: 5000, height: 5000 })
    expect(wide).toBe(1)
  })

  it('keeps the on-screen size when the frame draws smaller', () => {
    const zoom = getZoom(REGIONS.rows, {
      clear: 5000,
      height: 5000,
      scale: 0.5,
    })
    expect(zoom * 0.5).toBe(1)
  })

  it("puts Flow's cursor in the region, under the camera's zoom", () => {
    const { x, y, w, h } = REGIONS.owners
    const spot = getSpot('owners', { zoom: 0.5, clear: 900, height: 700 })
    expect(spot.x).toBeCloseTo((x + w * 0.85) * 0.5)
    expect(spot.y).toBeCloseTo((y + h * 0.38) * 0.5)
    // the form page has no region: the spot is in its clear part
    expect(getSpot('form', { zoom: 1, clear: 900, height: 700 })).toEqual({
      x: 360,
      y: 280,
      flip: false,
    })
    // near the pane's right edge the pill flips left of the pointer
    expect(getSpot('form', { zoom: 1, clear: 300, height: 700 }).flip).toBe(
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

  it('keeps the form card and Submit left of the right fade', () => {
    // 1280: the 576px pane reaches 24px for the form, so 480 clear pixels
    const narrow = getFormZoom({ clear: 480, embedded: false })
    expect((16 + 560) * narrow).toBeLessThanOrEqual(480)
    // 1440: 596 clear pixels, the card at 1:1
    expect(getFormZoom({ clear: 596, embedded: false })).toBe(1)
    expect(getFormZoom({ clear: 480, embedded: true })).toBe(1)
    // never below 0.75 on screen, whatever the frame's scale
    expect(getFormZoom({ clear: 100, embedded: false, scale: 0.5 })).toBe(1.5)
  })

  it('lays a fill region out only as wide as the clear part, so its middle is left of the fade', () => {
    // 1440: 528 clear app pixels; at zoom 0.5 the scene is laid out twice as wide
    expect(getSceneStyle(1, false, 528).width).toBe('528px')
    expect(getSceneStyle(0.5, false, 528).width).toBe('1056px')
    // before the first measure the clear part is not known yet: the window's width
    expect(getSceneStyle(1, false, -120).width).toBe('100%')
  })

  it("draws the sample deal at 1:1, as wide as the clear part, with Flow's cursor on its status menu", () => {
    expect(REGIONS.status).toMatchObject({ page: 'deal', zoom: 1, fill: true })
    expect(getVeilStyle('status')).toBeNull()
    // 1440: 528 clear pixels; the status button sits near the header's end
    const spot = getSpot('status', { zoom: 1, clear: 528, height: 700 })
    expect(spot.x).toBeCloseTo(448.8)
    expect(spot.y).toBeLessThan(40)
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
