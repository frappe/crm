import { describe, expect, it } from 'vitest'
import {
  LayoutCodeError,
  patchLayout,
  readLayout,
  resetLayout,
  resetNames,
} from '@/pageScripts/layoutSource'

// the `set` entries that hide or show items again
const hide = (names) =>
  names.map((name) => ({ name, key: 'hidden', value: true }))
const show = (names) =>
  names.map((name) => ({ name, key: 'hidden', value: null }))

const SCRIPT = `// the sales team's lead page
export default {
  header: {
    // asks first
    call_back: { label: 'Call back', run: (page) => page.call('x') },
  },
  tabs: {
    emails: { label: 'Mail', props: {} },
  },
  order: { header: ['call_back'] },
}
`

describe('patchLayout', () => {
  it('makes a script with only the layout keys when the site has none', () => {
    const source = patchLayout(null, {
      tabs: { order: ['activity', 'details'], set: hide(['emails']) },
      panelSections: {
        order: ['sla', 'next_step'],
        set: hide(['Lead Details']),
      },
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
      tabs: { order: ['details', 'activity'], set: hide(['emails', 'notes']) },
    })
    expect(source).toBe(`// the sales team's lead page
export default {
  header: {
    // asks first
    call_back: { label: 'Call back', run: (page) => page.call('x') },
  },
  tabs: {
    emails: { label: 'Mail', props: {}, hidden: true },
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
    const hidden = patchLayout(SCRIPT, {
      tabs: { set: hide(['emails', 'notes']) },
    })
    expect(
      patchLayout(hidden, { tabs: { set: show(['emails', 'notes']) } }),
    ).toBe(SCRIPT)
  })

  it('drops the list once its last item shows', () => {
    const source = patchLayout(null, { tabs: { set: hide(['emails']) } })
    expect(patchLayout(source, { tabs: { set: show(['emails']) } })).toBe(
      'export default {}\n',
    )
  })

  it('is the same script when patched twice', () => {
    const changes = {
      tabs: { order: ['details', 'activity'], set: hide(['notes']) },
      panelSections: { order: ['sla'], set: show(['sla']) },
    }
    const once = patchLayout(SCRIPT, changes)
    expect(patchLayout(once, changes)).toBe(once)
  })

  it('orders quick actions, sets a section collapsed and shows an item that is off by default', () => {
    const source = patchLayout(SCRIPT, {
      quickActions: {
        order: ['call', 'comment', 'attach'],
        set: hide(['print']),
      },
      panelSections: {
        set: [
          { name: 'Deal Details', key: 'collapsed', value: true },
          { name: 'contacts', key: 'collapsed', value: false },
        ],
      },
      tabs: { set: [{ name: 'comments', key: 'hidden', value: false }] },
    })
    expect(source).toBe(`// the sales team's lead page
export default {
  header: {
    // asks first
    call_back: { label: 'Call back', run: (page) => page.call('x') },
  },
  tabs: {
    emails: { label: 'Mail', props: {} },
    comments: { hidden: false },
  },
  order: { header: ['call_back'], quickActions: ['call', 'comment', 'attach'] },
  panelSections: {
    'Deal Details': { collapsed: true },
    contacts: { collapsed: false },
  },
  quickActions: {
    print: { hidden: true },
  },
}
`)
    const layout = readLayout(source)
    expect(layout.quickActions).toMatchObject({
      order: ['call', 'comment', 'attach'],
      items: { print: { hidden: true } },
    })
    expect(layout.panelSections.items).toEqual({
      'Deal Details': { collapsed: true },
      contacts: { collapsed: false },
    })
    expect(resetLayout(source)).toBe(SCRIPT)
  })

  it('changes a collapsed in place, next to the hidden of the same item', () => {
    const source = `export default {
  panelSections: { sla: { hidden: true, collapsed: true } },
}
`
    expect(
      patchLayout(source, {
        panelSections: {
          set: [
            { name: 'sla', key: 'collapsed', value: false },
            { name: 'sla', key: 'hidden', value: null },
          ],
        },
      }),
    ).toBe(`export default {
  panelSections: { sla: { collapsed: false } },
}
`)
  })

  it('refuses an item whose hidden or collapsed the script sets in code', () => {
    const source = `export default {
  quickActions: { call: { hidden: (page) => !page.doc.mobile_no } },
  panelSections: { sla: { collapsed: isBusy } },
}
`
    const layout = readLayout(source)
    expect(layout.quickActions.codeItems).toEqual(['call'])
    expect(layout.panelSections.codeItems).toEqual(['sla'])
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
      patchLayout('export default makeScript()\n', {
        tabs: { set: hide(['x']) },
      }),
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
      items: { emails: { hidden: true }, notes: { hidden: false } },
      codeItems: ['calls'],
    })
    expect(layout.panelSections).toMatchObject({
      order: null,
      items: { sla: { hidden: true } },
    })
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
    expect(listSpread.tabs.isItemsCode).toBe(true)
  })

  it('marks a script that does not parse as code with a syntax error', () => {
    const broken = readLayout("export default { a: 'x' b: 1 }")
    expect(broken).toMatchObject({ isCode: true, hasSyntaxError: true })
    expect(broken.tabs.isOrderCode).toBe(true)
    expect(readLayout('export default makeScript()\n').hasSyntaxError).toBe(
      undefined,
    )
  })

  it('reads no script as an empty layout', () => {
    expect(readLayout(null)).toMatchObject({
      isCode: false,
      tabs: { order: null, items: {} },
      quickActions: { order: null, items: {} },
    })
  })
})

describe('resetLayout', () => {
  it('removes only the layout keys', () => {
    const source = patchLayout(SCRIPT, {
      tabs: { order: ['details'], set: hide(['emails', 'notes']) },
      panelSections: { order: ['sla'], set: hide(['sla']) },
    })
    expect(resetLayout(source)).toBe(SCRIPT)
  })

  it('leaves a hidden or collapsed set in code', () => {
    const source = `export default {
  tabs: { notes: { hidden: (page) => page.isNew } },
  panelSections: { sla: { collapsed: true } },
}
`
    expect(resetLayout(source)).toBe(`export default {
  tabs: { notes: { hidden: (page) => page.isNew } },
}
`)
  })

  it('leaves a script without layout keys as it is', () => {
    expect(resetLayout(SCRIPT)).toBe(SCRIPT)
  })

  it('keeps People out of the kept-at-top group, and reads it back', () => {
    const source = patchLayout('export default {}\n', {
      panelSections: {
        order: ['sla', 'people'],
        set: [
          { name: 'people', key: 'sticky', value: false },
          { name: 'contacts', key: 'sticky', value: true },
        ],
      },
    })
    expect(source).toBe(`export default {
  order: { panelSections: ['sla', 'people'] },
  panelSections: {
    people: { sticky: false },
    contacts: { sticky: true },
  },
}
`)
    expect(readLayout(source).panelSections.items).toEqual({
      people: { sticky: false },
      contacts: { sticky: true },
    })
    expect(resetLayout(source)).toBe('export default {}\n')
  })

  it('reads, writes and removes a tab or quick action name, not one a script defines', () => {
    const source = patchLayout(SCRIPT, {
      tabs: {
        set: [
          { name: 'activity', key: 'label', value: "Ravi's timeline" },
          { name: 'activity', key: 'icon', value: 'lucide-history' },
        ],
      },
      quickActions: { set: [{ name: 'email', key: 'label', value: 'Write' }] },
    })
    const layout = readLayout(source)
    expect(layout.tabs.items).toEqual({
      activity: { label: "Ravi's timeline", icon: 'lucide-history' },
    })
    expect(layout.tabs.definedItems).toEqual(['emails'])
    expect(layout.quickActions.items).toEqual({ email: { label: 'Write' } })
    expect(source).toContain(
      `activity: { label: 'Ravi\\'s timeline', icon: 'lucide-history' }`,
    )
    expect(resetNames(source)).toBe(SCRIPT)
    expect(resetLayout(source)).toBe(SCRIPT)
  })

  it('leaves a script that does not parse as it is', () => {
    const broken = "export default { tabs: { a: { label: 'A' icon: 'x' } } }"
    expect(resetNames(broken)).toBe(broken)
  })

  it('marks a name set in code', () => {
    const layout = readLayout(`export default {
  tabs: { activity: { label: getLabel() } },
}
`)
    expect(layout.tabs.codeItems).toEqual(['activity'])
    expect(layout.tabs.items).toEqual({})
  })
})
