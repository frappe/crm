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
// the frame's padding (!py-10 !ps-10), the right fade and the page header above the welcome
const INSET = 40
export const FADE = 80
const HEADER = 48
// the welcome window's top in its column
const WELCOME_TOP = 20
/*
 * The bar above the pane's window (FlowSetupPreview) rides in the box, in the
 * frame's top padding: its bottom edge BAR_GAP above the window's top edge.
 * The box's top puts the bar's 20px line 8px down the pane, on the chat's first line.
 */
const BAR_GAP = 12
const PANE_TOP = 8 + 20 + BAR_GAP - INSET
export const BAR_STYLE = { bottom: `calc(100% - ${INSET - BAR_GAP}px)` }

// from this screen width (Tailwind's lg) the welcome sets its window beside the text, not under it
export const WELCOME_SPLIT = 1024
/*
 * Under this width (the welcome text's own min-[1400px] step) the welcome's
 * window comes 16px nearer the text and its sidebar is drawn narrower, so the
 * Leads list's Status column reaches the fade at 1280; its columns keep their widths.
 */
export const WELCOME_ROOMY = 1400
const WELCOME_NEARER = 16
const WELCOME_NARROW_SIDEBAR = 192

/**
 * The box the frame draws the window in, in px. Every window runs off the
 * screen's right edge and fades there. The pane's fills the pane, its window
 * just under the bar; the welcome's fills the right column the same way, so
 * the glide between them only moves it. On a narrow screen the welcome's window sits
 * under the text and runs off the bottom too.
 */
export function getBoxPlace({ welcome, viewWidth, viewHeight }) {
  const margin = Math.max(24, Math.round((viewWidth - 1152) / 2))
  const width = viewWidth - margin + INSET
  if (welcome && viewWidth < WELCOME_SPLIT) {
    return {
      left: 24 - INSET,
      top: -INSET,
      width,
      height: `${viewHeight - HEADER}px`,
    }
  }
  const top = welcome ? WELCOME_TOP : PANE_TOP
  const left = welcome && viewWidth < WELCOME_ROOMY ? -WELCOME_NEARER : 0
  return { left, top, width, height: `calc(100% - ${top}px)` }
}

/**
 * Where the pane's window starts its glide, as an offset from its own place:
 * the welcome window's place (`from`). The box keeps its start edge, so in
 * RTL the offset is between the right edges.
 */
export function getGlideStart(from, rect, rtl) {
  return {
    x: rtl ? from.left + from.width - rect.right : from.left - rect.left,
    y: from.top - rect.top,
  }
}

/**
 * The width the frame lays the app out at. SetupPreviewFrame draws it at
 * width × 0.92 / 0.75 / appWidth: this keeps the app at 1:1, about 23% wider
 * than the window, so its far side runs off the screen.
 */
export function getAppWidth(boxWidth) {
  return Math.round(((boxWidth - INSET) * 0.92) / 0.75)
}

/**
 * The window's clear width in app pixels: from the window's left edge to the
 * fade on the screen's right edge. `rootWidth` is the pane's, `boxLeft` the
 * box's place in it, `scale` how large the frame draws one app pixel.
 */
export function getClearWidth({ rootWidth, boxLeft, scale }) {
  return (rootWidth - boxLeft - INSET - FADE) / scale
}

// the chat and the preview share the screen 55/45
export const CHAT_SHARE = 0.55
// the pieces whose preview needs more width (owner's list): their window grows into the chat column's empty end
const WIDE_PIECES = ['form', 'import', 'team', 'pipeline']
// the chat's text column (FlowSetupTranscript: max-w-[672px] px-4)
const TEXT_WIDTH = 672
const TEXT_PADDING = 16
// the least space kept between the chat's text and the window
const TEXT_SPACE = 48

/**
 * How far the pane reaches back into the chat column (`chatWidth` px) for
 * this piece: up to TEXT_SPACE from the chat's text, which keeps its place.
 * With no empty space beside the text, it stays put.
 */
export function getReach(piece, chatWidth) {
  const gap = (chatWidth - TEXT_WIDTH) / 2
  if (!WIDE_PIECES.includes(piece) || gap <= 0) return 0
  return Math.round(gap + TEXT_PADDING + INSET - TEXT_SPACE)
}

/**
 * How far the chat's scroller ends before its column's end while the pane
 * reaches in, so its scrollbar stays beside the window and not under it.
 */
export function getChatInset(reach) {
  return Math.max(0, reach - INSET)
}

export const RAIL = 48
// the real sidebar's width (frappe-ui Sidebar's default)
export const SIDEBAR = 240

/* The welcome window's open sidebar width, in px: narrower under WELCOME_ROOMY. */
export function getWelcomeSidebar(viewWidth) {
  return viewWidth < WELCOME_ROOMY ? WELCOME_NARROW_SIDEBAR : SIDEBAR
}
// the kit List: its gutter is where the checkbox's ink lands, a row's own inset before it
const GUTTER = 20
const ROW_PADDING = 8
const CHECKBOX = 32
const GAP = 8
const LIST_START = RAIL + GUTTER - ROW_PADDING + CHECKBOX + GAP
// the Leads list's columns, in the order PreviewLeads draws them
export const COLUMNS = {
  name: 160,
  source: 104,
  owner: 144,
  status: 112,
  organization: 160,
}
const ROWS_END = LIST_START + COLUMNS.name + GAP + COLUMNS.source
const OWNERS_END = ROWS_END + GAP + COLUMNS.owner
// the Deals board: its columns start past the rail's gutter, with no checkbox column
const BOARD_START = RAIL + 20
// a Deals board column, as wide as the real one, with the gap after it
export const BOARD_COLUMN = 288
const BOARD_GAP = 8

export const REGIONS = {
  // the welcome screen's window: the whole CRM at 1:1
  overview: { sidebar: 'open', zoom: 1 },
  brand: { x: 0, y: 0, w: 248, h: 160, sidebar: 'open' },
  rows: { x: 0, y: 0, w: ROWS_END, h: 440, sidebar: 'rail', least: 0.85 },
  owners: { x: 0, y: 0, w: OWNERS_END, h: 440, sidebar: 'rail', least: 0.85 },
  team: { x: 0, y: 0, w: 440, h: 440, sidebar: 'rail', least: 0.85 },
  form: { page: 'form', sidebar: 'rail', zoom: 1 },
  // the Deals board: its first two columns left of the fade, readable as the Leads list; the next runs into the fade
  deals: {
    page: 'deals',
    x: 0,
    y: 0,
    w: BOARD_START + 2 * BOARD_COLUMN + BOARD_GAP,
    h: 400,
    sidebar: 'rail',
    least: 0.85,
  },
  // a sample deal at 1:1, laid out only as wide as the clear part: its status menu, open at the header's end, stays left of the fade
  status: { page: 'deal', sidebar: 'rail', zoom: 1, fill: true },
  // the open CRM, as "Open your CRM" will show it; the far columns run into the fade
  ready: {
    x: 0,
    y: 0,
    w: SIDEBAR + OWNERS_END - RAIL,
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
 * can go to. The form and deal pages have no region: the spot is in the clear part.
 */
export const SPOTS = {
  brand: { x: 0.4, y: 0.16 },
  rows: { x: 0.35, y: 0.38 },
  owners: { x: 0.85, y: 0.38 },
  team: { x: 0.6, y: 0.5 },
  form: { x: 0.4, y: 0.4 },
  ready: { x: 0.5, y: 0.38 },
  deals: { x: 0.3, y: 0.09 },
  status: { x: 0.85, y: 0.035 },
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

/* About how wide the cursor's pill draws `label`: its offset, icon, gap and padding, then ~8px a letter. */
export function getPillWidth(label) {
  return 54 + label.length * 8
}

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

// the form page's width: the embed's 416px form after its 32px padding; the public page's 560px card between 16px paddings
const FORM_WIDTH = { embedded: 480, public: 592 }

/**
 * The form page's zoom: as large as the clear part allows, so Submit stays
 * left of the fade, but never under 0.75 or past 1:1 on screen: on a pane
 * under about 430 clear pixels (screens under about 1100px) the card runs
 * into the fade.
 */
export function getFormZoom({ clear, embedded, scale = 1 }) {
  const needs = FORM_WIDTH[embedded ? 'embedded' : 'public']
  return clamp(clear / needs, 0.75 / scale, 1 / scale)
}

/*
 * The scene's style: scaled from its top left corner, laid out large enough
 * to fill the window, or only `clear` app pixels wide (a `fill` region).
 */
export function getSceneStyle(zoom, moving, clear = null) {
  return {
    width: clear > 0 ? `${clear / zoom}px` : `${100 / zoom}%`,
    height: `${100 / zoom}%`,
    transform: `scale(${zoom})`,
    transition: moving ? `transform ${EASE}` : 'none',
  }
}

export const EASE = '400ms cubic-bezier(.2,.8,.2,1)'

/* A value the preview swaps, such as the brand or the page: the old fades out, then the new in. */
export const SWAP = {
  mode: 'out-in',
  enterActiveClass:
    'transition-opacity duration-200 motion-reduce:transition-none',
  enterFromClass: 'opacity-0',
  leaveActiveClass:
    'transition-opacity duration-100 motion-reduce:transition-none',
  leaveToClass: 'opacity-0',
}

function clamp(value, least, most) {
  return Math.min(most, Math.max(least, value))
}
