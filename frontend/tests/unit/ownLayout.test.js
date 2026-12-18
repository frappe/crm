// The user's own record page layout as Arrange page reads and patches it
import {
  hasOldRow,
  patchOwnLayout,
  readOwnList,
  readTeamLayout,
} from '@/components/GenericRecord/customize/ownLayout'
import { readLayout } from '@/pageScripts/layoutSource'

const list = (values = {}) => ({
  order: null,
  items: {},
  isOrderCode: false,
  isItemsCode: false,
  codeItems: [],
  ...values,
})
const empty = { tabs: list(), panelSections: list(), quickActions: list() }
const row = (script, priority = 0, creation = '2026-12-01') => ({
  script,
  priority,
  creation,
})
const PAGE = 'export default {}'

describe('patchOwnLayout', () => {
  it('sets order and item keys and leaves the given layout as it was', () => {
    const layout = { tabs: { calls: { hidden: true } } }
    const next = patchOwnLayout(layout, {
      tabs: {
        order: ['notes', 'activity'],
        set: [{ name: 'emails', key: 'hidden', value: true }],
      },
      panelSections: { set: [{ name: 'people', key: 'sticky', value: false }] },
    })
    expect(next).toEqual({
      order: { tabs: ['notes', 'activity'] },
      tabs: { calls: { hidden: true }, emails: { hidden: true } },
      panelSections: { people: { sticky: false } },
    })
    expect(layout).toEqual({ tabs: { calls: { hidden: true } } })
  })

  it('drops a null key, then an empty item and an empty list', () => {
    const next = patchOwnLayout(
      { tabs: { calls: { hidden: true } } },
      { tabs: { set: [{ name: 'calls', key: 'hidden', value: null }] } },
    )
    expect(next).toEqual({})
  })
})

describe('readTeamLayout', () => {
  it('merges the page scripts in layer order, the later one winning a key', () => {
    const reads = {
      a: {
        ...empty,
        tabs: list({ order: ['notes'], items: { calls: { hidden: true } } }),
      },
      b: {
        ...empty,
        tabs: list({
          order: ['emails'],
          items: { calls: { hidden: false } },
          codeItems: ['sms'],
        }),
      },
    }
    const team = readTeamLayout(
      [row(`${PAGE} // b`, 1), row(`${PAGE} // a`, 0), row('class Deal {}', 0)],
      (script) => reads[script.slice(-1)],
    )
    expect(team.tabs.order).toEqual(['emails'])
    expect(team.tabs.items).toEqual({ calls: { hidden: false } })
    expect(team.tabs.codeItems).toEqual(['sms'])
  })

  it('leaves out a script that does not parse, so it locks nothing', () => {
    const team = readTeamLayout(
      [
        row(
          "export default { header: { score: { label: 'Score' run: 'x' } } }",
        ),
        row('export default { tabs: { calls: { hidden: true } } }', 1),
      ],
      readLayout,
    )
    for (const name of ['tabs', 'panelSections', 'quickActions']) {
      expect(team[name].isOrderCode).toBe(false)
      expect(team[name].isItemsCode).toBe(false)
    }
    expect(team.tabs.items).toEqual({ calls: { hidden: true } })
  })

  it('keeps a script whose default export is code locking the lists', () => {
    const team = readTeamLayout(
      [row('export default makeScript()')],
      readLayout,
    )
    expect(team.tabs.isOrderCode).toBe(true)
    expect(team.panelSections.isItemsCode).toBe(true)
  })
})

describe('readOwnList', () => {
  it("is the user's layout with the team's code marks", () => {
    const team = list({ isOrderCode: true, codeItems: ['sms'] })
    expect(
      readOwnList(
        { order: { tabs: ['notes'] }, tabs: { calls: { hidden: true } } },
        'tabs',
        team,
      ),
    ).toEqual({
      order: ['notes'],
      items: { calls: { hidden: true } },
      isOrderCode: true,
      isItemsCode: false,
      codeItems: ['sms'],
      definedItems: [],
    })
    expect(readOwnList(null, 'tabs', team).order).toBe(null)
  })
})

describe('hasOldRow', () => {
  it('finds a row in the old class format', () => {
    expect(hasOldRow([row(PAGE)])).toBe(false)
    expect(hasOldRow([row(PAGE), row('class Deal {}')])).toBe(true)
  })
})
