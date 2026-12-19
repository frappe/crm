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

export const REGIONS = {
  // the welcome screen's window: the whole CRM at 1:1
  overview: { sidebar: 'open', zoom: 1 },
  brand: { x: 0, y: 0, w: 248, h: 160, sidebar: 'open' },
  rows: { x: 0, y: 0, w: ROWS_END, h: 440, sidebar: 'rail', least: 0.85 },
  owners: { x: 0, y: 0, w: OWNERS_END, h: 440, sidebar: 'rail', least: 0.85 },
  team: { x: 0, y: 0, w: 440, h: 440, sidebar: 'rail', least: 0.85 },
  form: { page: 'form', sidebar: 'rail', zoom: 1 },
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
}

export function getRegionKey(piece) {
  return PIECE_REGIONS[piece] || 'rows'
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
