import { navigateCommands } from '@/components/CommandPalette/navigateCommands'
import { getSidebarSections } from '@/utils/navigation'

const resolve = (to) =>
  to.name
    ? `/${to.name.toLowerCase()}${to.query?.view ? `?view=${to.query.view}` : ''}`
    : to.path

const views = {
  getView: () => null,
  getPinnedViews: () => [],
  getPublicViews: () => [],
}

function section(name, links, hideLabel = false) {
  return { key: name, name, hideLabel, views: links }
}

function link(label, to) {
  return { key: label, label, icon: 'list', to }
}

describe('navigateCommands', () => {
  beforeEach(() => {
    window.doctype_slugs = {
      'site-visit': 'Site Visit',
      'crm-lead': 'CRM Lead',
    }
  })

  it("draws the sidebar's rows, each section's rows saying the section", () => {
    const commands = navigateCommands(
      [
        section('All Views', [link('Leads', { name: 'Leads' })], true),
        section('Pinned Views', [
          link('Hot', { name: 'Leads', query: { view: 'v1' } }),
        ]),
      ],
      [],
      resolve,
    )
    expect(commands.map((c) => [c.title, c.subtitle])).toEqual([
      ['Leads', ''],
      ['Hot', 'Pinned Views'],
    ])
  })

  it('opens a link row at its own address', () => {
    const [command] = navigateCommands(
      [
        section(
          'All Views',
          [
            {
              key: 'r',
              label: 'Report',
              icon: 'link',
              href: '/report',
              newTab: true,
            },
          ],
          true,
        ),
      ],
      [],
      resolve,
      // a link row has no route, so it is never asked for its doctype
      (to) => to.name,
    )
    expect(command).toMatchObject({ href: '/report', newTab: true })
    expect(command.to).toBeUndefined()
  })

  it('opens a found doctype at its list, below the sidebar rows', () => {
    const [command] = navigateCommands([], [{ doctype: 'Site Visit' }], resolve)
    expect(command).toMatchObject({
      title: 'Site Visit',
      group: 'Navigate',
      to: { path: '/site-visit' },
    })
    expect(command.weight).toBeLessThan(0.7)
  })

  it('leaves out a doctype whose list a sidebar row opens', () => {
    const commands = navigateCommands(
      [section('All Views', [link('Leads', { name: 'Leads' })], true)],
      [{ doctype: 'CRM Lead' }, { doctype: 'Site Visit' }],
      resolve,
    )
    expect(commands.map((c) => c.title)).toEqual(['Leads', 'Site Visit'])
  })

  it('draws one row per address', () => {
    const leads = link('Leads', { name: 'Leads' })
    const commands = navigateCommands(
      [section('All Views', [leads], true), section('Mine', [leads])],
      [],
      resolve,
    )
    expect(commands).toHaveLength(1)
  })

  it('skips a doctype that does not open in CRM', () => {
    expect(navigateCommands([], [{ doctype: 'Unknown' }], resolve)).toEqual([])
  })
})

describe('getSidebarSections', () => {
  it('fills a views section from the saved views and drops empty sections', () => {
    const pinned = {
      name: 'v1',
      label: 'Hot',
      route_name: 'Leads',
      type: 'list',
    }
    const sections = getSidebarSections(
      [
        {
          key: 'pinned_views',
          type: 'View Section',
          label: 'Pinned Views',
          child: 0,
        },
        {
          key: 'public_views',
          type: 'View Section',
          label: 'Public Views',
          child: 0,
        },
      ],
      { ...views, getPinnedViews: () => [pinned] },
    )
    expect(sections.map((s) => [s.name, s.views.map((v) => v.label)])).toEqual([
      ['Pinned Views', ['Hot']],
    ])
  })
})
