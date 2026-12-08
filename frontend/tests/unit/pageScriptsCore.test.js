// The page script core: detection, compile, the schema's strictness and the
// page commands. No CRM code is involved.
import schemaJson from '../../../crm/page_scripts/schema.json'
import { createDescription } from '@/pageScripts/core/describe'
import { createPage } from '@/pageScripts/core/page'
import { ProblemLog } from '@/pageScripts/core/problems'
import { PageSchema } from '@/pageScripts/core/schema'
import {
  compilePageScript,
  isPageScriptModule,
  isPageScriptSource,
} from '@/pageScripts/core/source'
import { validateDefinition } from '@/pageScripts/core/validate'
import { buildControllers } from '@/pageScripts/core/controller'

const generic = new PageSchema(schemaJson, { page: 'generic' })
// a page without panelSections, whose tabs take no linkedList
const narrowJson = structuredClone(schemaJson)
narrowJson.views.Form.keys.tabs.pages.narrow = {
  builtin: [],
  skipProperties: ['linkedList'],
}
const narrow = new PageSchema(narrowJson, { page: 'narrow' })

function check(
  definition,
  schema = generic,
  knownNames = { fields: ['status', 'website', 'products.qty'] },
) {
  const problems = []
  validateDefinition(definition, schema, {
    report: (p) => problems.push(p),
    doctype: 'CRM Deal',
    knownNames,
  })
  return problems
}

describe('detection', () => {
  it('finds a top-level export default, not one in a comment', () => {
    expect(isPageScriptSource('export default {}')).toBe(true)
    expect(
      isPageScriptSource('// helper\nconst a = 1\n\nexport default { a }'),
    ).toBe(true)
    expect(isPageScriptSource('/* export default {} */ class CRMDeal {}')).toBe(
      false,
    )
    expect(isPageScriptSource('// export default {}\nclass CRMDeal {}')).toBe(
      false,
    )
    expect(isPageScriptSource('class CRMDeal {}')).toBe(false)
    expect(isPageScriptSource('function setupForm() {}')).toBe(false)
    expect(isPageScriptSource(null)).toBe(false)
  })

  it('finds a bundled module whose default export is an object', () => {
    expect(isPageScriptModule({ default: { header: {} } })).toBe(true)
    expect(isPageScriptModule({ CRMDeal: class {} })).toBe(false)
    expect(isPageScriptModule({ default: class {} })).toBe(false)
  })

  it('compiles the default export, with helpers declared after it', () => {
    const definition = compilePageScript(
      'export default { value: twice(2) }\nfunction twice(n) { return n * 2 }',
    )
    expect(definition.value).toBe(4)
    expect(() => compilePageScript('export default {')).toThrow(SyntaxError)
  })
})

describe('strictness', () => {
  const codes = (problems) => problems.map((p) => [p.code, p.path])

  it('accepts a correct script', () => {
    expect(
      check({
        header: { visit: { label: 'Visit', hidden: () => false, run: 'x.y' } },
        tabs: {
          emails: { hidden: true },
          deals: {
            label: 'Deals',
            linkedList: { doctype: 'CRM Deal', fieldname: 'organization' },
          },
        },
        quickActions: { email: { hidden: true } },
        statuses: ['Open'],
        order: { tabs: ['deals'] },
        fields: {
          status: { reqd: true, onChange() {} },
          'products.qty': { onChange() {} },
        },
        onOpen() {},
      }),
    ).toEqual([])
  })

  it('reports an unknown key with the known ones', () => {
    const [problem] = check({ heading: {} })
    expect(problem).toMatchObject({ code: 'unknown_key', path: 'heading' })
    expect(problem.known).toContain('header')
  })

  it('reports an unknown item that has nothing to add', () => {
    const [problem] = check({ tabs: { email: { hidden: true } } })
    expect(problem).toMatchObject({ code: 'unknown_item', path: 'tabs.email' })
    expect(problem.known).toContain('emails')
  })

  it('reports an unknown property, a wrong type and a wrong shape', () => {
    expect(
      codes(check({ header: { a: { label: 'A', run() {}, onClick() {} } } })),
    ).toEqual([['unknown_property', 'header.a.onClick']])
    expect(codes(check({ header: { a: { label: 'A', run: 5 } } }))).toEqual([
      ['wrong_type', 'header.a.run'],
    ])
    expect(codes(check({ tabs: [] }))).toEqual([['wrong_shape', 'tabs']])
    expect(codes(check({ onOpen: 'x' }))).toEqual([['wrong_type', 'onOpen']])
  })

  it('reports keys and properties the page does not have', () => {
    expect(codes(check({ panelSections: {} }, narrow))).toEqual([
      ['not_on_page', 'panelSections'],
    ])
    expect(
      codes(check({ tabs: { x: { label: 'X', linkedList: {} } } }, narrow)),
    ).toEqual([['not_on_page', 'tabs.x.linkedList']])
  })

  it('warns on an unknown field and on a property a built-in item ignores', () => {
    expect(check({ fields: { lost_reasn: { reqd: true } } })[0]).toMatchObject({
      code: 'unknown_field',
    })
    // a layout section name takes hidden and label only, and is not checked here
    expect(check({ fields: { details_section: { hidden: true } } })).toEqual([])
    expect(codes(check({ tabs: { emails: { render: () => null } } }))).toEqual([
      ['not_patchable', 'tabs.emails.render'],
    ])
  })

  it('passes every check for a value the caller marks unknown', () => {
    const unknown = Symbol('unknown')
    const problems = []
    validateDefinition(
      {
        tabs: unknown,
        header: { a: unknown, b: { label: unknown, run: unknown } },
        order: unknown,
      },
      generic,
      {
        report: (p) => problems.push(p),
        doctype: 'CRM Deal',
        isUnknown: (value) => value === unknown,
      },
    )
    expect(problems).toEqual([])
    // without isUnknown the same values are wrong
    expect(check({ tabs: unknown }).map((p) => p.code)).toEqual(['wrong_shape'])
  })
})

describe('page', () => {
  function page(host = {}) {
    const problems = []
    return {
      page: createPage(host, generic, (p) => problems.push(p)),
      problems,
    }
  }

  it('reads through the host and keeps a reactive state', () => {
    const { page: p } = page({
      doc: () => ({ name: 'D-1' }),
      isNew: () => false,
    })
    expect(p.doc.name).toBe('D-1')
    expect(p.isNew).toBe(false)
    p.state.count = 1
    expect(p.state.count).toBe(1)
  })

  it('reports an unknown command, and a command with no meaning here', () => {
    const { page: p, problems } = page({ tabs: { activate: null } })
    p.toast.warn('x')
    p.goto('x')
    p.tabs.activate('data')
    expect(problems.map((x) => x.code)).toEqual([
      'unknown_command',
      'unknown_command',
      'not_on_page',
    ])
  })

  it('reports a property set on page', () => {
    const { page: p, problems } = page()
    p.ready = true
    expect(problems).toMatchObject([
      { code: 'unknown_command', path: 'page.ready' },
    ])
  })
})

describe('description', () => {
  it('reports a property function that returns a promise, once per property, and leaves the value out', async () => {
    const log = new ProblemLog({ logger: { error() {}, warn() {} } })
    const report = (p) => log.report(p)
    const p = createPage({}, generic, report)
    const description = createDescription(
      {
        header: {
          a: { label: 'A', hidden: async (page) => page.state.on },
          b: { label: 'B', hidden: () => Promise.reject(new Error('no')) },
        },
      },
      generic,
      p,
      report,
    )
    expect(description.value.header.map((a) => a.hidden)).toEqual([
      undefined,
      undefined,
    ])
    p.state.on = true
    expect(description.value.header[0].hidden).toBeUndefined()
    expect(log.list().map((x) => [x.code, x.path])).toEqual([
      ['promise_in_value', 'header.a.hidden'],
      ['promise_in_value', 'header.b.hidden'],
    ])
    expect(log.list()[0].message).toContain('onOpen')
  })
})

describe('controllers', () => {
  it('reports a handler that throws and keeps the page going', async () => {
    const problems = []
    const [parent] = buildControllers(
      {
        onOpen() {
          throw new Error('boom')
        },
      },
      { className: 'CRMDeal', page: {}, report: (p) => problems.push(p) },
    )
    await parent.onLoad()
    expect(problems[0]).toMatchObject({
      code: 'handler_failed',
      path: 'onOpen',
    })
  })
})

describe('beforeSave', () => {
  // a field error as page.fields.setError returns it on a record
  class FieldError extends Error {}
  const page = {
    doc: { close_date: '2025-01-01' },
    fields: { setError: (fieldname, message) => new FieldError(message) },
  }

  function build(beforeSave) {
    const problems = []
    const stopped = vi.fn()
    const [parent] = buildControllers(
      { beforeSave },
      {
        className: 'CRMDeal',
        page,
        report: (p) => problems.push(p),
        onSaveStopped: stopped,
      },
    )
    return { parent, problems, stopped }
  }

  const bugs = {
    TypeError: (page) => page.doc.missing.field,
    // eslint-disable-next-line no-undef
    ReferenceError: () => notDefined,
    RangeError: () => new Array(-1),
    SyntaxError: () => {
      throw new SyntaxError('bad')
    },
    'a rejected TypeError': async (page) => page.doc.missing.field,
  }
  for (const [name, beforeSave] of Object.entries(bugs)) {
    it(`reports ${name} and lets the save go on`, async () => {
      const { parent, problems, stopped } = build(beforeSave)
      await expect(parent.onValidate()).resolves.toBeUndefined()
      expect(problems).toHaveLength(1)
      expect(problems[0]).toMatchObject({
        code: 'handler_failed',
        path: 'beforeSave',
      })
      expect(stopped).not.toHaveBeenCalled()
    })
  }

  const throws = {
    'a field error': (page) => page.fields.setError('close_date', 'Too early'),
    'an Error': () => new Error('No'),
    'a string': () => 'No',
  }
  for (const [name, makeValue] of Object.entries(throws)) {
    it(`stops the save on ${name}, not reported`, async () => {
      const value = makeValue(page)
      const { parent, problems, stopped } = build(() => {
        throw value
      })
      await expect(parent.onValidate()).rejects.toBe(value)
      expect(stopped).toHaveBeenCalledWith(value)
      expect(problems).toHaveLength(0)
    })
  }

  it('runs the same for onBeforeCreate', async () => {
    const bug = build((page) => page.doc.missing.field)
    await expect(bug.parent.onBeforeCreate()).resolves.toBeUndefined()
    expect(bug.problems).toHaveLength(1)
    expect(bug.stopped).not.toHaveBeenCalled()

    const error = new Error('No')
    const stop = build(() => {
      throw error
    })
    await expect(stop.parent.onBeforeCreate()).rejects.toBe(error)
    expect(stop.stopped).toHaveBeenCalledWith(error)
    expect(stop.problems).toHaveLength(0)
  })
})

describe('problem log', () => {
  it('logs each problem once, with its level from the schema', () => {
    const logger = { error: vi.fn(), warn: vi.fn() }
    const log = new ProblemLog({ levels: schemaJson.problems, logger })
    log.report({ script: 's', path: 'p', code: 'unknown_key', message: 'm' })
    log.report({ script: 's', path: 'p', code: 'unknown_key', message: 'm' })
    log.report({ script: 's', path: 'f', code: 'unknown_field', message: 'm' })
    expect(log.list().map((p) => p.level)).toEqual(['error', 'warning'])
    expect(logger.error).toHaveBeenCalledOnce()
    expect(logger.warn).toHaveBeenCalledOnce()
  })
})
