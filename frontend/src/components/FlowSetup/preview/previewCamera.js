/*
 * The live preview's camera. One CRM scene stays mounted; each region is a
 * transform on it. The scene's left edge never moves: the zoom brings the
 * region's far side into the clear part of the window, left of the faded edge.
 *
 * Regions are in scene pixels. `least` and `most` are on-screen sizes (1 is
 * 1:1 with the screen), so text stays readable on a narrow pane: past `least`,
 * the far side of the region runs into the fade. A region with `zoom` is drawn
 * at that on-screen size whatever its width.
 */
const RAIL = 48
const LIST_START = RAIL + 20
// the Leads list's columns, in the order PreviewLeads draws them
export const COLUMNS = {
  name: 160,
  source: 104,
  owner: 144,
  status: 112,
  organization: 160,
}
const ROWS_END = LIST_START + COLUMNS.name + COLUMNS.source
const OWNERS_END = ROWS_END + COLUMNS.owner
// a Deals board column, as wide as the real one, with the gap after it
export const BOARD_COLUMN = 288
const BOARD_GAP = 8
// the deal page is drawn this wide, so its status menu at the far end stays in view
export const DEAL_WIDTH = 560

export const REGIONS = {
  // the welcome screen's window: the whole CRM at 1:1
  overview: { sidebar: 'open', zoom: 1 },
  brand: { x: 0, y: 0, w: 248, h: 160, sidebar: 'open' },
  rows: { x: 0, y: 0, w: ROWS_END, h: 440, sidebar: 'rail', least: 0.85 },
  owners: { x: 0, y: 0, w: OWNERS_END, h: 440, sidebar: 'rail', least: 0.85 },
  team: { x: 0, y: 0, w: 440, h: 440, sidebar: 'rail', least: 0.85 },
  form: { page: 'form', sidebar: 'rail', zoom: 1 },
  // the Deals board: its first columns; the later ones run into the fade
  deals: {
    page: 'deals',
    x: 0,
    y: 0,
    w: LIST_START + 3 * (BOARD_COLUMN + BOARD_GAP),
    h: 400,
    sidebar: 'rail',
    least: 0.7,
  },
  // a deal's header with its status menu open: the stages a deal moves through
  status: {
    page: 'deal',
    x: 0,
    y: 0,
    w: RAIL + DEAL_WIDTH,
    h: 400,
    sidebar: 'rail',
    least: 0.85,
  },
  // the open CRM, as "Open your CRM" will show it; the far columns run into the fade
  ready: {
    x: 0,
    y: 0,
    w: 224 + OWNERS_END - RAIL,
    h: 440,
    sidebar: 'open',
    least: 0.85,
  },
}

// the open piece's key (setupPreview.region) → the region the camera frames
const PIECE_REGIONS = {
  website: 'brand',
  channels: 'rows',
  email: 'rows',
  import: 'rows',
  form: 'form',
  team: 'team',
  owners: 'owners',
  ready: 'ready',
  pipeline: 'deals',
  deal_status: 'status',
}

export function getRegionKey(piece) {
  return PIECE_REGIONS[piece] || 'rows'
}

/*
 * Where Flow's cursor presses while it applies a save, as fractions of the
 * region: the brand name, the first lead's name, its owner, the people a lead
 * can go to. The form page has no region: the spot is in its clear part.
 */
export const SPOTS = {
  brand: { x: 0.4, y: 0.16 },
  rows: { x: 0.35, y: 0.38 },
  owners: { x: 0.85, y: 0.38 },
  team: { x: 0.6, y: 0.5 },
  form: { x: 0.4, y: 0.4 },
  ready: { x: 0.5, y: 0.38 },
  deals: { x: 0.3, y: 0.09 },
  status: { x: 0.85, y: 0.07 },
}

// what glows once the change is in
export const HOT = {
  brand: 'brand',
  rows: 'rows',
  owners: 'owners',
  team: 'team',
  deals: 'stages',
  status: 'stages',
}

/**
 * The cursor's spot in the app's pixels, under the camera's `zoom`. `clear`
 * and `height` (app pixels) place it on the form page, which has no region.
 */
export function getSpot(key, { zoom, clear, height }) {
  const region = REGIONS[key]
  const at = SPOTS[key] ?? SPOTS.rows
  const spot =
    region.w == null
      ? { x: clear * at.x, y: height * at.y }
      : {
          x: (region.x + region.w * at.x) * zoom,
          y: (region.y + region.h * at.y) * zoom,
        }
  // the pill goes left of the pointer when it would run into the fade
  return { ...spot, flip: spot.x + PILL > clear }
}
const PILL = 240

/*
 * The veil over everything but the region, in scene pixels: a very thick
 * border around a rounded hole. The form page has no region and no veil.
 */
const VEIL = 3000
export function getVeilStyle(key) {
  const region = REGIONS[key]
  if (region.w == null) return null
  const px = (value) => `${value}px`
  return {
    left: px(region.x - 8 - VEIL),
    top: px(region.y - 8 - VEIL),
    width: px(region.w + 16 + VEIL * 2),
    height: px(region.h + 16 + VEIL * 2),
    borderWidth: px(VEIL),
    borderRadius: px(VEIL + 12),
  }
}

/**
 * The camera's zoom for a region, relative to the frame's own scale.
 * `clear` and `height` are the window's clear width and height in app pixels;
 * `scale` is how large the frame draws one app pixel on screen.
 */
export function getZoom(region, { clear, height, scale = 1 }) {
  if (region.zoom) return region.zoom / scale
  const fit = Math.min(
    (clear - 8) / (region.x + region.w),
    (height * 0.95) / (region.y + region.h),
  )
  return clamp(fit, (region.least ?? 0.5) / scale, (region.most ?? 1) / scale)
}

/* The scene's style: scaled from its top left corner, laid out large enough to fill the window. */
export function getSceneStyle(zoom, moving) {
  return {
    width: `${100 / zoom}%`,
    height: `${100 / zoom}%`,
    transform: `scale(${zoom})`,
    transition: moving ? `transform ${EASE}` : 'none',
  }
}

export const EASE = '400ms cubic-bezier(.2,.8,.2,1)'

function clamp(value, least, most) {
  return Math.min(most, Math.max(least, value))
}
