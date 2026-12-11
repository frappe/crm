import { createHash } from 'node:crypto'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { build } from 'vite'
import { appPages } from './app-pages.js'

/**
 * Bundles the page script checker (src/pageScripts/checker/check.js, the
 * engine core it imports and acorn) into one ES module in the Python package,
 * which runs it with `node`. The manifest beside it holds the sha256 of each
 * source file, so a server test can tell when the bundle is older than its
 * sources. Run with `yarn build:checker`.
 */
const FRONTEND = import.meta.dirname
const REPO = path.resolve(FRONTEND, '..')
const OUT_DIR = path.join(REPO, 'crm/page_scripts/checker')
const ENTRY = path.join(FRONTEND, 'src/pageScripts/checker/check.js')
// the folders the bundle's own modules may come from
const SOURCE_FOLDERS = ['frontend/src/', 'crm/crm_pages/']
const BUNDLE = 'checker.mjs'
const MANIFEST = 'manifest.json'
const ACORN = path.join(FRONTEND, 'node_modules/acorn')
const ACORN_VERSION = readJson(path.join(ACORN, 'package.json')).version

const BANNER = `// Built by \`yarn build:checker\` in frontend/ from src/pageScripts/checker/check.js. Do not edit.
// Includes acorn ${ACORN_VERSION} (MIT License, see acorn.LICENSE beside this file).`

await build({
  configFile: false,
  root: FRONTEND,
  logLevel: 'warn',
  // no other app's views.json in the committed bundle: Python sends an app's own
  plugins: [appPages([]), writeManifest()],
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: ENTRY,
    outDir: OUT_DIR,
    emptyOutDir: false,
    minify: false,
    target: 'node18',
    copyPublicDir: false,
    rolldownOptions: {
      // no `//#region <path>` comments, so the bundle is the same on every machine
      experimental: { attachDebugInfo: 'none' },
      output: { format: 'es', entryFileNames: BUNDLE, banner: BANNER },
    },
  },
})
copyFileSync(path.join(ACORN, 'LICENSE'), path.join(OUT_DIR, 'acorn.LICENSE'))

/** Writes the manifest from the module graph once the bundle is written. */
function writeManifest() {
  return {
    name: 'checker-manifest',
    writeBundle(options, bundle) {
      const chunk = bundle[BUNDLE]
      const sources = {}
      const packages = {}
      for (const id of [...chunk.moduleIds].sort()) {
        // virtual:app-pages, empty here
        if (id.startsWith('\0')) continue
        if (id.includes('/node_modules/acorn/')) {
          packages.acorn = ACORN_VERSION
          continue
        }
        const file = path.relative(REPO, id)
        if (!SOURCE_FOLDERS.some((folder) => file.startsWith(folder)))
          throw new Error(`Unexpected module in the checker bundle: ${id}`)
        sources[file] = sha256(readFileSync(id))
      }
      const manifest = {
        about:
          'The inputs of checker.mjs. Rebuild with: cd frontend && yarn build:checker',
        bundle: sha256(readFileSync(path.join(OUT_DIR, BUNDLE))),
        sources,
        packages,
      }
      writeFileSync(
        path.join(OUT_DIR, MANIFEST),
        JSON.stringify(manifest, null, '\t') + '\n',
      )
    },
  }
}

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}
