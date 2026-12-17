import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'

const uiRoot = path.resolve(import.meta.dirname, '../../frappe/ui')

// CRM aliases @framework/ui to frappe's ui folder instead of installing it, so the
// package's `exports` map does not apply. Mirror its exact subpaths here: an import of
// `@framework/ui/FormLayout` (as @whatsapp/ui does) goes to the file the package
// exports, not to a missing `src/FormLayout`. Exact matches only, so deeper imports
// such as `@framework/ui/utils/translate` still fall through to `src/`, as `./*` does.
export function frameworkUIExportAliases() {
  const { exports } = JSON.parse(
    fs.readFileSync(path.join(uiRoot, 'package.json'), 'utf8'),
  )
  return Object.entries(exports)
    .filter(([subpath]) => subpath !== '.' && !subpath.includes('*'))
    .map(([subpath, target]) => ({
      find: new RegExp(`^${escapeRegExp('@framework/ui' + subpath.slice(1))}$`),
      replacement: path.join(
        uiRoot,
        typeof target === 'string' ? target : target.import,
      ),
    }))
}

// the field kit's Code editor loads a CodeMirror language pack per fieldtype and lints JSON
const CODE_PACKS = [
  '@codemirror/lang-css',
  '@codemirror/lang-html',
  '@codemirror/lang-javascript',
  '@codemirror/lang-json',
  '@codemirror/lang-markdown',
  '@codemirror/lang-python',
  '@codemirror/lang-sass',
  '@codemirror/lang-sql',
  '@codemirror/lang-xml',
  '@codemirror/lang-yaml',
  '@codemirror/lint',
]

// CRM installs the JSON and Markdown ones and lint; each absent one resolves to a plain
// stand-in, so a Code field in that language stays plain text instead of logging an install
// hint. An installed pack is used as it is.
export function absentCodePackAliases() {
  const require = createRequire(import.meta.url)
  const plain = path.resolve(
    import.meta.dirname,
    'src/fieldKit/plainCodePack.js',
  )
  return CODE_PACKS.filter((pack) => !isInstalled(require, pack)).map(
    (pack) => ({
      find: new RegExp(`^${escapeRegExp(pack)}$`),
      replacement: plain,
    }),
  )
}

// by its folder: a pack's `exports` may hide its package.json from require.resolve
function isInstalled(require, pack) {
  return (require.resolve.paths(pack) || []).some((folder) =>
    fs.existsSync(path.join(folder, pack, 'package.json')),
  )
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
