import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { truthy } from '@/utils/formConditions'

// the public page's reader, straight out of the template it ships in
const template = readFileSync(
  join(
    dirname(fileURLToPath(import.meta.url)),
    '../../../crm/templates/includes/crm_form_logic.js',
  ),
  'utf8',
)
const pageSource = template
  .split('// [conditional-eval:start]')[1]
  .split('// [conditional-eval:end]')[0]
// eslint-disable-next-line no-new-func
const pageTruthy = new Function(`${pageSource}; return truthy`)()

const doc = { organization: 'Acme', first_name: 'Al', n: '10', items: [1] }

const CASES = [
  'organization',
  'missing',
  'items',
  'eval:doc.organization == "Acme"',
  "eval:doc.organization != 'Acme'",
  'eval:doc.n > 5',
  'eval:doc.n <= 5',
  'eval:doc.first_name && doc.organization',
  'eval:!doc.missing',
  'eval:!(doc.missing || doc.organization)',
  'eval:(doc.a || doc.organization) && doc.first_name',
  'eval:doc.missing && doc.organization',
  'eval:doc.organization || doc.missing',
  'eval:doc.missing && doc.organization || doc.first_name',
  'eval:doc["organization"] === "Acme"',
  'eval:doc.items.length',
  'eval:parent.organization',
  'eval:true',
  'eval:null',
  'fn:something',
  'eval:["Acme", "Other"].includes(doc.organization)',
  'eval:![10, 20].includes(doc.n)',
  'eval:doc.items?.length',
  'eval:doc.missing?.length',
  "eval:doc.organization == 'Acme';",
  'eval:["Acme"]',
  'eval:["Acme"].map(doc.organization)',
]

describe('form builder conditions', () => {
  it('reads field names and eval: conditions as the public page does', () => {
    for (const expression of CASES) {
      for (const fallback of [true, false]) {
        expect(truthy(expression, doc, fallback), expression).toBe(
          pageTruthy(expression, doc, fallback),
        )
      }
    }
  })

  it('reads both sides of && and ||', () => {
    expect(truthy('eval:doc.missing && doc.organization', doc, true)).toBe(
      false,
    )
    expect(truthy('eval:doc.organization || doc.missing', doc, false)).toBe(
      true,
    )
  })

  it('shows a field while the field it names has a value', () => {
    expect(truthy('organization', doc, false)).toBe(true)
    expect(truthy('organization', {}, true)).toBe(false)
    expect(truthy('eval:doc.organization == "Acme"', doc, false)).toBe(true)
    expect(truthy('', doc, true)).toBe(true)
  })

  const SCRIPTS = [
    'eval:window',
    'eval:globalThis',
    'eval:constructor',
    'eval:alert(1)',
    'eval:fetch("/x")',
    'eval:doc.constructor.constructor("return 1")()',
    'eval:(0).constructor.constructor("return 1")()',
    'eval:doc.x = 1',
    'eval:`${1}`',
  ]
  for (const expression of SCRIPTS) {
    it(`never runs ${expression}`, () => {
      expect(truthy(expression, doc, false)).toBe(false)
      expect(truthy(expression, doc, true)).toBe(true)
    })
  }

  it('leaves no side effect behind', () => {
    globalThis.__ran = false
    truthy('eval:(globalThis.__ran = true)', doc, false)
    truthy('eval:(window.__ran = true) == true', doc, false)
    expect(globalThis.__ran).toBe(false)
    delete globalThis.__ran
  })
})
