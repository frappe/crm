import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('frappe-ui', () => ({}))

const {
  STORY_DONE,
  createWelcomeStory,
  getStoryCursor,
  getStoryFrame,
  getStoryRows,
  getStorySteps,
  getStoryTeam,
  STORY_BRAND,
  STORY_SITE,
} = await import('@/components/FlowSetup/preview/welcomeStory')

describe('welcome story frames', () => {
  it('starts empty and unbranded, with the cursor on the brand', () => {
    const frame = getStoryFrame(0)
    expect(frame).toMatchObject({ brand: false, rows: 0, team: 0, owners: 0 })
    expect(frame.dots).toBe(false)
    expect(frame.beat).toBe('website')
  })

  it('walks the beats: brand, leads, team, owners, done', () => {
    expect(getStoryFrame(850)).toMatchObject({ brand: true, beat: 'website' })
    expect(getStoryFrame(1600)).toMatchObject({ rows: 1, beat: 'leads' })
    expect(getStoryFrame(3400)).toMatchObject({ team: 1, beat: 'team' })
    expect(getStoryFrame(4500)).toMatchObject({ owners: 2, beat: 'owners' })
    expect(getStoryFrame(5200)).toMatchObject({ dots: true, beat: 'done' })
  })

  it('glows the rows that just came in, then lets them go', () => {
    expect(getStoryFrame(1800).glow.rows).toEqual([0, 2])
    expect(getStoryFrame(3200).glow.rows).toBeNull()
    expect(getStoryFrame(900).glow.brand).toBe(true)
    expect(getStoryFrame(1500).glow.brand).toBe(false)
  })

  it('presses just before each change', () => {
    expect(getStoryFrame(700).pressed).toBe(true)
    expect(getStoryFrame(800).pressed).toBe(false)
    expect(getStoryFrame(1000).pressed).toBe(false)
  })

  it('ends with everything in and no cursor', () => {
    const rows = getStoryRows(STORY_DONE)
    expect(STORY_DONE.beat).toBeNull()
    expect(rows.every((row) => !row.ghost && row.owner && !row.muted)).toBe(
      true,
    )
    expect(rows.some((row) => row.flash || row.ownerFlash)).toBe(false)
    expect(getStoryTeam(STORY_DONE).every((person) => person.shown)).toBe(true)
  })

  it('fills rows in before their owners', () => {
    const rows = getStoryRows(getStoryFrame(2000))
    expect(rows.filter((row) => !row.ghost)).toHaveLength(4)
    expect(rows.every((row) => row.owner === null && row.muted)).toBe(true)
  })
})

describe('welcome story brand and cursor', () => {
  it("tells Frappe's story whatever the site's own brand is", () => {
    expect(STORY_SITE).toBe('frappe.io')
    expect(STORY_BRAND).toMatchObject({ name: 'Frappe', mark: false })
    expect(STORY_BRAND.logo).toContain('frappe-logo.png')
    // the file is a full square; the preview rounds it like frappe.io's icon
    expect(STORY_BRAND.rounded).toBe(true)
  })

  it('points at the element each beat changes', () => {
    const at = (t) => getStoryCursor(getStoryFrame(t), 'acme.com')
    expect(at(100)).toMatchObject({
      label: 'Reading acme.com',
      target: '[data-story="brand"]',
    })
    expect(at(1600).target).toBe('[data-story="row-0"]')
    expect(at(2600).target).toBe('[data-story="row-1"]')
    expect(at(3500).target).toBe('[data-story="team"]')
    expect(at(5200).label).toBe('Done')
  })
})

describe('welcome story clock', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('plays three runs with a pause between, then holds done', () => {
    const story = createWelcomeStory({})
    story.start()
    vi.advanceTimersByTime(500 + 2000)
    expect(story.frame.value.beat).toBe('leads')
    // run 1 ends at 5100 + 3000 hold, then the empty frame waits 4000
    vi.advanceTimersByTime(6200)
    expect(story.frame.value.rows).toBe(0)
    // the cursor steps away while the empty CRM waits
    expect(story.frame.value.beat).toBeNull()
    vi.advanceTimersByTime(4000 + 2000)
    expect(story.frame.value.rows).toBeGreaterThan(0)
    vi.advanceTimersByTime(60000)
    expect(story.frame.value).toBe(STORY_DONE)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('settles to done and stops its timers', () => {
    const story = createWelcomeStory({})
    story.start()
    vi.advanceTimersByTime(1500)
    story.settle()
    expect(story.frame.value).toBe(STORY_DONE)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stops on unmount without changing the frame', () => {
    const story = createWelcomeStory({})
    story.start()
    vi.advanceTimersByTime(1500)
    const frame = story.frame.value
    story.stop()
    expect(vi.getTimerCount()).toBe(0)
    expect(story.frame.value).toBe(frame)
  })

  it('shows done at once with reduced motion, and starts no timer', () => {
    const story = createWelcomeStory({ reduced: true })
    story.start()
    expect(story.frame.value).toBe(STORY_DONE)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('plays on when ?t= is not a number', () => {
    const story = createWelcomeStory({ held: 'abc' })
    story.start()
    expect(story.frame.value.beat).toBe('website')
    expect(vi.getTimerCount()).toBe(1)
  })

  it('holds ?t= at that moment, even when settled', () => {
    const story = createWelcomeStory({ held: '1800' })
    story.start()
    expect(vi.getTimerCount()).toBe(0)
    expect(story.frame.value.rows).toBe(3)
    story.settle()
    expect(story.frame.value.rows).toBe(3)
  })
})

describe('welcome steps', () => {
  const statuses = (frame) => getStorySteps(frame).map((step) => step.status)

  it('lists the story beats in order', () => {
    expect(getStorySteps(getStoryFrame(0)).map((step) => step.key)).toEqual([
      'website',
      'leads',
      'team',
      'owners',
    ])
  })

  it('lights the step the story is on and checks the ones it finished', () => {
    expect(statuses(getStoryFrame(100))).toEqual([
      'current',
      'next',
      'next',
      'next',
    ])
    expect(statuses(getStoryFrame(1600))).toEqual([
      'done',
      'current',
      'next',
      'next',
    ])
    expect(statuses(getStoryFrame(4500))).toEqual([
      'done',
      'done',
      'done',
      'current',
    ])
    expect(statuses(getStoryFrame(5200))).toEqual(Array(4).fill('done'))
  })

  it('checks every step once the story settles, and resets between runs', () => {
    expect(statuses(STORY_DONE)).toEqual(Array(4).fill('done'))
    const pause = { ...getStoryFrame(0), beat: null }
    expect(statuses(pause)).toEqual(Array(4).fill('next'))
  })
})
