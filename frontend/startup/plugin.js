import fs from 'fs'
import path from 'path'

const PLACEHOLDER = '<!-- startup-skeleton -->'
const STYLESHEET = /\s*<link\b[^>]*\brel="stylesheet"[^>]*>/g

const read = (file) =>
  fs.readFileSync(path.join(import.meta.dirname, file), 'utf8')

/** Writes the skeleton into the page itself, so it draws before any file loads. */
export function addSkeleton(html) {
  const skeleton =
    `<style>\n${read('skeleton.css')}</style>\n` +
    `<div class="startup"></div>\n<script>\n${read('skeleton.js')}</script>`
  return html.replace(PLACEHOLDER, () => skeleton)
}

/** Moves the stylesheets in <head> to the end of <body>: in <head> they block the first paint. */
export function moveStylesheets(html) {
  const links = html.match(STYLESHEET) ?? []
  return html
    .replace(STYLESHEET, '')
    .replace('</body>', () => `${links.join('')}\n  </body>`)
}

/** Draws the shape of the page while the app loads. */
export function startupSkeleton() {
  return [
    {
      name: 'crm-startup-skeleton',
      transformIndexHtml: { order: 'pre', handler: addSkeleton },
    },
    {
      name: 'crm-styles-after-skeleton',
      apply: 'build',
      // 'post': after Vite adds the stylesheets and frappe-ui adds the boot script
      transformIndexHtml: { order: 'post', handler: moveStylesheets },
    },
  ]
}
