import { getSampleRows } from './previewRows'
import { shallowRef } from 'vue'

/*
 * The welcome window's story: the sample CRM fills in the way setup will, with
 * Flow's cursor doing each part. A frame says how far it has got at `t` ms:
 * brand, lead rows, team, owners, then status dots. It plays RUNS times with a
 * pause between runs, then holds the done state.
 */
const RUNS = 3
const HOLD = 3000
const PAUSE = 4000
const GLOW = 600
const TICK = 50

// when each change starts, and how far apart its rows or people come in (ms)
const BRAND_AT = 800
const ROWS_AT = 1500
const ROW_EVERY = 150
const TEAM_AT = 3300
const PERSON_EVERY = 160
const OWNERS_AT = 4400
const OWNER_EVERY = 80
const FILLED = 5100

const BEATS = [
  { until: 900, key: 'website' },
  { until: 2700, key: 'leads' },
  { until: 3800, key: 'team' },
  { until: FILLED, key: 'owners' },
  { until: Infinity, key: 'done' },
]
// the cursor presses just before each change
const PRESSES = [BRAND_AT, ROWS_AT, TEAM_AT, OWNERS_AT]

const SAMPLE_ROWS = getSampleRows()
const ROWS = SAMPLE_ROWS.length
const TEAM = [
  ...new Map(SAMPLE_ROWS.map((row) => [row.owner.name, row.owner])).values(),
]

export function getStoryFrame(t) {
  const team = ticks(t, TEAM_AT, PERSON_EVERY, TEAM.length)
  return {
    brand: t >= BRAND_AT,
    rows: ticks(t, ROWS_AT, ROW_EVERY, ROWS),
    team,
    owners: ticks(t, OWNERS_AT, OWNER_EVERY, ROWS),
    dots: t >= FILLED,
    glow: {
      brand: t >= BRAND_AT && t < BRAND_AT + GLOW,
      rows: getRecent(t, ROWS_AT, ROW_EVERY),
      team: team > 0 && t < TEAM_AT + PERSON_EVERY * (TEAM.length - 1) + GLOW,
      owners: getRecent(t, OWNERS_AT, OWNER_EVERY),
    },
    beat: (BEATS.find((item) => t < item.until) ?? BEATS.at(-1)).key,
    pressed: PRESSES.some((at) => t >= at - 140 && t < at - 20),
  }
}

/* Everything in, no cursor: after the last run, on reduced motion, and on leaving. */
export const STORY_DONE = Object.freeze({
  ...getStoryFrame(Infinity),
  beat: null,
})

/* Between runs: the empty CRM, the cursor away. */
const STORY_PAUSE = Object.freeze({ ...getStoryFrame(0), beat: null })

/**
 * The story's clock. `held` (the page's ?t=<ms>) stills it at that moment for
 * screenshots; reduced motion starts and stays done. `start` and `stop` follow
 * the welcome's mount; `settle` jumps to done.
 */
export function createWelcomeStory({ held, reduced }) {
  const heldAt = held === '' || held === null ? NaN : Number(held)
  const isHeld = Number.isFinite(heldAt)
  const first = isHeld
    ? getStoryFrame(heldAt)
    : reduced
      ? STORY_DONE
      : getStoryFrame(0)
  const frame = shallowRef(first)
  let timer
  let wait
  let run = 0
  let last = JSON.stringify(first)

  function show(next) {
    const key = JSON.stringify(next)
    if (key === last) return
    last = key
    frame.value = next
  }

  function play() {
    const begun = Date.now()
    run += 1
    timer = setInterval(() => {
      const t = Date.now() - begun
      if (t < FILLED + HOLD) return show(getStoryFrame(t))
      clearInterval(timer)
      if (run >= RUNS) return show(STORY_DONE)
      show(STORY_PAUSE)
      wait = setTimeout(play, PAUSE)
    }, TICK)
  }

  function start() {
    if (!isHeld && !reduced) wait = setTimeout(play, 500)
  }

  function stop() {
    clearInterval(timer)
    clearTimeout(wait)
  }

  function settle() {
    stop()
    if (!isHeld) show(STORY_DONE)
  }

  return { frame, start, stop, settle }
}

/* The sample rows as far as the frame has filled them. */
export function getStoryRows(frame) {
  return SAMPLE_ROWS.map((row, index) => ({
    ...row,
    ghost: index >= frame.rows,
    owner: index < frame.owners ? row.owner : null,
    muted: !frame.dots,
    flash: isWithin(index, frame.glow.rows),
    ownerFlash: isWithin(index, frame.glow.owners),
  }))
}

/**
 * The welcome's setup steps as the story plays them: the beat's step is
 * current, the ones before it done. Done at the end; all next between runs.
 */
export function getStorySteps(frame) {
  const at = frame.beat
    ? BEATS.findIndex((item) => item.key === frame.beat)
    : frame.dots
      ? BEATS.length
      : -1
  return BEATS.slice(0, -1).map(({ key }, index) => ({
    key,
    status: index < at ? 'done' : index === at ? 'current' : 'next',
  }))
}

/* The team avatars in the list header, the ones invited so far shown. */
export function getStoryTeam(frame) {
  return TEAM.map((person, index) => ({
    ...person,
    key: person.name,
    shown: index < frame.team,
  }))
}

/* The story's company, whatever the site's own brand is: Flow reads frappe.io and brings in Frappe. */
export const STORY_SITE = 'frappe.io'
const FRAPPE_LOGO = '/assets/frappe/images/frappe-logo.png'
export const ROUNDED_ICON = 'overflow-hidden rounded-[22%]'
export const STORY_BRAND = {
  name: 'Frappe',
  logo: FRAPPE_LOGO,
  favicon: FRAPPE_LOGO,
  mark: false,
  // the file is a full square: round it as frappe.io's own icon is
  rounded: true,
}

/* What the cursor's label says, and the element it points at, per beat. */
export function getStoryCursor(frame, site) {
  const labels = {
    website: __('Reading {0}', [site]),
    leads: __('Adding leads from Gmail'),
    team: __('Inviting your team'),
    owners: __('Assigning owners'),
    done: __('Done'),
  }
  const targets = {
    website: 'brand',
    leads: `row-${Math.min(Math.max(frame.rows - 1, 0), 1)}`,
    team: 'team',
    owners: 'owner-0',
    done: 'status-1',
  }
  return {
    label: labels[frame.beat],
    target: `[data-story="${targets[frame.beat]}"]`,
    pressed: frame.pressed,
  }
}

function ticks(t, from, every, most) {
  return t < from ? 0 : Math.min(most, Math.floor((t - from) / every) + 1)
}

/* The rows that changed in the last moment, as [first, last]. */
function getRecent(t, from, every) {
  const last = ticks(t, from, every, ROWS) - 1
  const first = Math.max(0, Math.ceil((t - GLOW - from) / every))
  return last < first || first >= ROWS ? null : [first, last]
}

function isWithin(index, range) {
  return Boolean(range) && index >= range[0] && index <= range[1]
}
