/*
 * The live preview's camera. One CRM scene stays mounted; each region is a
 * transform on it. The scene's left edge never moves: the zoom brings the
 * region's far side inside the window.
 *
 * Regions are in scene pixels. `least` and `most` are on-screen sizes (1 is
 * 1:1 with the screen), so text stays readable on a narrow pane: past `least`,
 * the far side of the region runs off the window's end. A region with `zoom`
 * is drawn at that on-screen size whatever its width.
 */
// how large the window draws the app on screen: the whole window fits, so the CRM is drawn smaller
export const SCALE = 0.8

// the frame's padding around the window (!p-10)
const INSET = 40
// the bar above the pane's window; it sits partly in the frame's top padding
const BAR_TOP = 20

/**
 * The box the frame draws the window in. The whole window shows, all four
 * corners: the welcome's spans the page's centred column and ends INSET
 * above the bottom of the welcome's slot; the pane's fills the pane under its bar.
 */
export function getBoxPlace({ welcome, viewWidth }) {
  if (!welcome) {
    return {
      top: `${BAR_TOP}px`,
      width: '100%',
      height: `calc(100% - ${BAR_TOP}px)`,
    }
  }
  const windowLeft = Math.max(24, Math.round((viewWidth - 1152) / 2))
  return {
    insetInlineStart: `${windowLeft - INSET}px`,
    top: `-${INSET}px`,
    width: `${viewWidth - 2 * windowLeft + 2 * INSET}px`,
    height: `calc(100% + ${INSET}px)`,
  }
}

// the chat and the preview share the screen 55/45
export const CHAT_SHARE = 0.55
// the pieces whose preview needs more width (owner's list): their window grows into the chat column's empty end
const WIDE_PIECES = ['form', 'import', 'team']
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

/**
 * Where the pane's window starts its glide, as an offset from its own place:
 * the welcome window's place (`from`). The box keeps its start edge as it
 * resizes, so in RTL the offset is between the right edges.
 */
export function getGlideStart(from, rect, rtl) {
  return {
    x: rtl ? from.left + from.width - rect.right : from.left - rect.left,
    y: from.top - rect.top,
  }
}

const RAIL = 48
// the real sidebar's width (frappe-ui Sidebar's default)
const SIDEBAR = 240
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

// the welcome screen's window: the whole CRM, as large as the window draws it
const OVERVIEW = { sidebar: 'open', zoom: SCALE }

export const REGIONS = {
  overview: OVERVIEW,
  brand: { x: 0, y: 0, w: 248, h: 160, sidebar: 'open' },
  rows: { x: 0, y: 0, w: ROWS_END, h: 440, sidebar: 'rail', least: 0.85 },
  owners: { x: 0, y: 0, w: OWNERS_END, h: 440, sidebar: 'rail', least: 0.85 },
  team: { x: 0, y: 0, w: 440, h: 440, sidebar: 'rail', least: 0.85 },
  form: { page: 'form', sidebar: 'rail', zoom: 1 },
  // an empty Leads page: its empty state is in the middle, so the whole page shows
  page: { ...OVERVIEW, sidebar: 'rail' },
  // the open CRM, as "Open your CRM" will show it; on a narrow pane the far columns run off the end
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
}

export function getRegionKey(piece) {
  return PIECE_REGIONS[piece] || 'rows'
}

/* With no leads to frame, the rows region frames the whole page. */
export function getEmptyRegionKey(key) {
  return key === 'rows' ? 'page' : key
}

/*
 * Where Flow's cursor presses while it applies a save, as fractions of the
 * region: the brand name, the first lead's name, its owner, the people a lead
 * can go to. The form page has no region: the spot is in the app's width.
 */
export const SPOTS = {
  brand: { x: 0.4, y: 0.16 },
  rows: { x: 0.35, y: 0.38 },
  owners: { x: 0.85, y: 0.38 },
  team: { x: 0.6, y: 0.5 },
  form: { x: 0.4, y: 0.4 },
  ready: { x: 0.5, y: 0.38 },
}

// what glows once the change is in
export const HOT = {
  brand: 'brand',
  rows: 'rows',
  owners: 'owners',
  team: 'team',
}

/**
 * The cursor's spot in the app's pixels, under the camera's `zoom`. `width`
 * (the app's width) and `height` (app pixels) place it on the form page,
 * which has no region.
 */
export function getSpot(key, { zoom, width, height }) {
  const region = REGIONS[key]
  const at = SPOTS[key] ?? SPOTS.rows
  const spot =
    region.w == null
      ? { x: width * at.x, y: height * at.y }
      : {
          x: (region.x + region.w * at.x) * zoom,
          y: (region.y + region.h * at.y) * zoom,
        }
  // the pill goes left of the pointer when it would run off the window's end
  return { ...spot, flip: spot.x + PILL > width }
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
 * `width` and `height` are the app's size in app pixels;
 * `scale` is how large the frame draws one app pixel on screen.
 */
export function getZoom(region, { width, height, scale = 1 }) {
  if (region.zoom) return region.zoom / scale
  const fit = Math.min(
    (width - 8) / (region.x + region.w),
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
