import { marked } from 'marked'
import { sanitizeHTML } from '@/utils'

const HOST = 'https://docs.frappe.io'
const VIDEO = /\.(mp4|mov|webm)$/i
const CALLOUT = /^:::(tip|note|caution)[^\n]*\n([\s\S]*?)^:::\s*$/gm
const FILE =
  /(!\[[^\]]*\]\()([^\s)][^\n]*?\.(?:png|jpe?g|gif|webp|svg|mp4|mov|webm))\)/gi
const calloutIcons = {
  tip: 'lucide-lightbulb',
  note: 'lucide-info',
  caution: 'lucide-triangle-alert',
}

/** The address of a file in the docs. Uploaded names can hold spaces and brackets. */
export function wikiFile(path) {
  const url = /%[0-9a-f]{2}/i.test(path) ? path : encodeURI(path)
  const safe = url.replaceAll('(', '%28').replaceAll(')', '%29')
  return new URL(safe, HOST).href
}

/** Turns a docs page into `{ html, headings }`; links to other CRM pages carry `data-page`. */
export function renderWikiPage(markdown) {
  const text = withCallouts(markdown).replace(
    FILE,
    (_, start, path) => `${start}${wikiFile(path)})`,
  )
  const body = new DOMParser().parseFromString(
    sanitizeHTML(marked.parse(text, { async: false })),
    'text/html',
  ).body
  body.querySelectorAll('img').forEach(prepareMedia)
  body.querySelectorAll('a[href]').forEach(prepareLink)
  return { html: body.innerHTML, headings: numberHeadings(body) }
}

function withCallouts(markdown) {
  return markdown.replace(CALLOUT, (_, kind, content) =>
    // sign-up tips are for visitors of the docs, not for people already in CRM
    content.includes('/dashboard/signup')
      ? ''
      : `<div class="callout"><span class="${calloutIcons[kind]}"></span><div>\n\n${content}\n\n</div></div>\n`,
  )
}

function prepareMedia(image) {
  const src = image.getAttribute('src') || ''
  if (VIDEO.test(src)) {
    const video = image.ownerDocument.createElement('video')
    video.setAttribute('src', wikiFile(src))
    video.setAttribute('controls', '')
    video.setAttribute('preload', 'metadata')
    return image.replaceWith(video)
  }
  image.setAttribute('src', wikiFile(src))
  image.setAttribute('loading', 'lazy')
  image.setAttribute('referrerpolicy', 'no-referrer')
}

function prepareLink(link) {
  const href = link.getAttribute('href')
  if (href.startsWith('#')) return
  const page = href.replace(HOST, '').match(/^\/crm\/([^#?]+)/)?.[1]
  if (page) link.dataset.page = page
  if (href.startsWith('/')) link.setAttribute('href', HOST + href)
  link.setAttribute('target', '_blank')
  link.setAttribute('rel', 'noopener noreferrer')
}

function numberHeadings(body) {
  return [...body.querySelectorAll('h2, h3, h4')].flatMap((heading) => {
    const label = heading.textContent.trim()
    heading.id = (label.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).join('-')
    return heading.tagName === 'H2' ? [{ id: heading.id, label }] : []
  })
}
