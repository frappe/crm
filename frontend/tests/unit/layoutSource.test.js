import { describe, expect, it } from 'vitest'
import {
  LayoutCodeError,
  patchLayout,
  readLayout,
  resetLayout,
} from '@/pageScripts/layoutSource'

const SCRIPT = `// the sales team's lead page
export default {
  header: {
    // asks first
    call_back: { label: 'Call back', run: (page) => page.call('x') },
  },
  tabs: {
    emails: { label: 'Mail' },
  },
  order: { header: ['call_back'] },
}
`

describe('patchLayout', () => {
  it('makes a script with only the layout keys when the site has none', () => {
    const source = patchLayout(null, {
      tabs: { order: ['activity', 'details'], hide: ['emails'] },
      panelSections: { order: ['sla', 'next_step'], hide: ['Lead Details'] },
    })
    expect(source).toBe(`export default {
  order: { tabs: ['activity', 'details'], panelSections: ['sla', 'next_step'] },
  tabs: {
    emails: { hidden: true },
  },
  panelSections: {
    'Lead Details': { hidden: true },
  },
}
`)
  })

  it('keeps every other byte of a script, its comments too', () => {
    const source = patchLayout(SCRIPT, {
      tabs: { order: ['details', 'activity'], hide: ['emails', 'notes'] },
    })
    expect(source).toBe(`// the sales team's lead page
export default {
  header: {
    // asks first
    call_back: { label: 'Call back', run: (page) => page.call('x') },
  },
  tabs: {
    emails: { label: 'Mail', hidden: true },
    notes: { hidden: true },
  },
  order: { header: ['call_back'], tabs: ['details', 'activity'] },
}
`)
  })

  it('replaces an order list in place', () => {
    const source = `export default {
  order: {
    tabs: ['activity'], // ours
  },
}
`
    expect(patchLayout(source, { tabs: { order: ['notes', 'activity'] } }))
      .toBe(`export default {
  order: {
    tabs: ['notes', 'activity'], // ours
  },
}
`)
  })

  it('puts a long order on a line for each name', () => {
    const names = ['activity', 'emails', 'details', 'comments', 'calls']
    const source = patchLayout('export default {\n  order: {},\n}\n', {
      tabs: { order: [...names, 'tasks', 'notes', 'attachments'] },
    })
    expect(source).toContain(`  order: {
    tabs: [
      'activity',
      'emails',`)
    expect(source).toContain(`      'attachments',
    ],
  },`)
  })

  it('shows an item again by dropping its hidden, and an item it left empty', () => {
    const hidden = patchLayout(SCRIPT, { tabs: { hide: ['emails', 'notes'] } })
    expect(patchLayout(hidden, { tabs: { show: ['emails', 'notes'] } })).toBe(
      SCRIPT,
    )
  })

  it('drops the list once its last item shows', () => {
    const source = patchLayout(null, { tabs: { hide: ['emails'] } })
    expect(patchLayout(source, { tabs: { show: ['emails'] } })).toBe(
      'export default {}\n',
    )
  })

  it('is the same script when patched twice', () => {
    const changes = {
      tabs: { order: ['details', 'activity'], hide: ['notes'] },
      panelSections: { order: ['sla'], show: ['sla'] },
    }
    const once = patchLayout(SCRIPT, changes)
    expect(patchLayout(once, changes)).toBe(once)
  })

  it('refuses an order the script works out in code', () => {
    const source = `const ORDER = ['notes']
export default { order: { tabs: (page) => ORDER } }
`
    expect(readLayout(source).tabs.isOrderCode).toBe(true)
    expect(() =>
      patchLayout(`export default { order: ORDER }\n`, {
        tabs: { order: ['notes'] },
      }),
    ).toThrow(LayoutCodeError)
  })

  it('refuses a script whose default export is not an object literal', () => {
    expect(readLayout('export default makeScript()\n').isCode).toBe(true)
    expect(() =>
      patchLayout('export default makeScript()\n', { tabs: { hide: ['x'] } }),
    ).toThrow(LayoutCodeError)
  })
})

describe('readLayout', () => {
  it('reads the literal order and hidden names', () => {
    const source = `export default {
  tabs: { emails: { hidden: true }, notes: { hidden: false }, calls: { hidden: isQuiet } },
  panelSections: { sla: { hidden: true } },
  order: { tabs: ['notes', 'activity'] },
}
`
    const layout = readLayout(source)
    expect(layout.isCode).toBe(false)
    expect(layout.tabs).toMatchObject({
      order: ['notes', 'activity'],
      isOrderCode: false,
      hidden: ['emails'],
      codeHidden: ['calls'],
    })
    expect(layout.panelSections).toMatchObject({ order: null, hidden: ['sla'] })
  })

  it('calls an order made with a variable or a spread code', () => {
    const variable = readLayout(
      `const T = ['a']\nexport default { order: { tabs: T } }`,
    )
    expect(variable.tabs.isOrderCode).toBe(true)
    expect(variable.panelSections.isOrderCode).toBe(false)
    const spread = readLayout(`export default { order: { tabs: [...T, 'b'] } }`)
    expect(spread.tabs.isOrderCode).toBe(true)
    const listSpread = readLayout(`export default { tabs: { ...T } }`)
    expect(listSpread.tabs.isHiddenCode).toBe(true)
  })

  it('reads no script as an empty layout', () => {
    expect(readLayout(null)).toMatchObject({
      isCode: false,
      tabs: { order: null, hidden: [] },
    })
  })
})

describe('resetLayout', () => {
  it('removes only the four layout keys', () => {
    const source = patchLayout(SCRIPT, {
      tabs: { order: ['details'], hide: ['emails', 'notes'] },
      panelSections: { order: ['sla'], hide: ['sla'] },
    })
    expect(resetLayout(source)).toBe(SCRIPT)
  })

  it('leaves a script without layout keys as it is', () => {
    expect(resetLayout(SCRIPT)).toBe(SCRIPT)
  })
})
