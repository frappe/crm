import fs from 'fs'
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

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
