// The runtime gives the codes in crm/page_scripts/parity_cases.json, the
// table the server's checker is tested against too.
import parity from '../../../crm/page_scripts/parity_cases.json'
import schemaJson from '../../../crm/page_scripts/schema.json'
import { createPage } from '@/pageScripts/core/page'
import { PageSchema } from '@/pageScripts/core/schema'
import {
  compilePageScript,
  isPageScriptSource,
} from '@/pageScripts/core/source'
import { validateDefinition } from '@/pageScripts/core/validate'
import { getAppTabs } from '@/pageFiles/views'

function runtimeCodes({ script, page, view = 'Form' }) {
  const problems = []
  const report = (problem) => problems.push([problem.code, problem.path])
  let definition
  try {
    definition = compilePageScript(script)
  } catch (error) {
    if (error instanceof SyntaxError) return [['syntax', '']]
    throw error
  }
  const schema = new PageSchema(schemaJson, { view, page })
  validateDefinition(definition, schema, {
    report,
    doctype: 'CRM Deal',
    knownNames: parity.knownNames,
    // as on the page, where CRM Deal's record.js adds these tabs first
    addedNames: {
      tabs: view === 'Form' ? Object.keys(getAppTabs('CRM Deal')) : [],
    },
  })
  if (typeof definition.onOpen === 'function') {
    const doc = { status: 'Open', website: 'example.com' }
    const host = { doc: () => doc, commands: runtimeCommands() }
    definition.onOpen(createPage(host, schema, report))
  }
  return problems
}

// the cases' app commands, each with a run that does nothing
function runtimeCommands() {
  return Object.fromEntries(
    Object.entries(parity.commands).map(([app, commands]) => [
      app,
      Object.fromEntries(
        Object.entries(commands).map(([name, command]) => [
          name,
          { ...command, run: () => {} },
        ]),
      ),
    ]),
  )
}

describe('runtime and checker parity', () => {
  for (const testCase of parity.cases) {
    it(testCase.name, () => {
      expect(runtimeCodes(testCase)).toEqual(testCase.codes)
    })
  }
})

describe('detection parity', () => {
  for (const { name, source, repeat, isPageScript } of parity.detection) {
    it(name, () => {
      const prefix = repeat ? repeat[0].repeat(repeat[1]) : ''
      expect(isPageScriptSource(prefix + source)).toBe(isPageScript)
    })
  }
})
