// The Cards view's card (utils/cards.js), the view types a doctype offers
// (pageFiles/views.js) and the cards.js rules the checker adds (pageScripts/cardRules.js).
import { checkCardKeys } from '@/pageScripts/cardRules'
import {
  getDefaultViewType,
  getViewTypes,
  getViewsProblems,
} from '@/pageFiles/views'
import {
  getCardBody,
  getCardFields,
  getCardLayout,
  getCardMenu,
  getCardSubtitle,
  getCardTitle,
} from '@/utils/cards'
import { getAllowedViews, getCell } from '@/utils/genericList'

const NOTE_META = {
  title_field: 'title',
  fields: [
    { fieldname: 'title', fieldtype: 'Data' },
    { fieldname: 'content', fieldtype: 'Text Editor' },
    { fieldname: 'summary', fieldtype: 'Small Text' },
    { fieldname: 'reference_doctype', fieldtype: 'Link', options: 'DocType' },
    {
      fieldname: 'reference_docname',
      fieldtype: 'Dynamic Link',
      options: 'reference_doctype',
    },
    { fieldname: 'deal', fieldtype: 'Link', options: 'CRM Deal' },
    { fieldname: 'kind', fieldtype: 'Select', options: 'Call\nMeeting' },
  ],
}
const LINK_TITLES = {
  'CRM Deal::CRM-DEAL-1': 'Acme Corp',
  'CRM Lead::CRM-LEAD-1': 'Sara Mehta',
}
const NOTE_CARDS = {
  title: 'title',
  subtitle: 'reference_docname',
  body: 'content',
  bodyLines: 3,
  footer: ['owner', 'modified'],
}

describe('getCardLayout', () => {
  it('takes cards.js as it is', () => {
    expect(getCardLayout(NOTE_CARDS, NOTE_META)).toEqual(NOTE_CARDS)
  })

  it('defaults the title to the title field, else the name, and the body to 3 lines', () => {
    expect(getCardLayout({}, NOTE_META)).toEqual({
      title: 'title',
      subtitle: null,
      body: null,
      bodyLines: 3,
      footer: [],
    })
    expect(getCardLayout({}, { fields: [] }).title).toBe('name')
  })

  it('keeps bodyLines to 1–6 and the footer to two fields', () => {
    const layout = getCardLayout(
      { bodyLines: 9, footer: ['owner', 'modified', 'creation'] },
      NOTE_META,
    )
    expect(layout.bodyLines).toBe(3)
    expect(layout.footer).toEqual(['owner', 'modified'])
    expect(getCardLayout({ bodyLines: 6 }, NOTE_META).bodyLines).toBe(6)
    expect(getCardLayout({ bodyLines: 0 }, NOTE_META).bodyLines).toBe(3)
  })
})

describe('getCardFields', () => {
  it("loads each field cards.js names, and a Dynamic Link subtitle's doctype", () => {
    expect(
      getCardFields(getCardLayout(NOTE_CARDS, NOTE_META), NOTE_META),
    ).toEqual([
      'title',
      'reference_docname',
      'reference_doctype',
      'content',
      'owner',
      'modified',
    ])
  })

  it('leaves out the name, which every row has', () => {
    expect(getCardFields(getCardLayout({}, { fields: [] }))).toEqual([])
  })
})

describe('getCardTitle', () => {
  const layout = getCardLayout(NOTE_CARDS, NOTE_META)

  it("is the title field, as cards.js's column formats it", () => {
    const row = { name: 'n1', title: 'Pricing' }
    expect(getCardTitle(row, layout)).toBe('Pricing')
    const columns = [{ fieldname: 'title', format: (v) => v.toUpperCase() }]
    expect(getCardTitle(row, layout, columns)).toBe('PRICING')
  })

  it('falls back to the name when the title is empty', () => {
    expect(getCardTitle({ name: 'n1', title: '' }, layout)).toBe('n1')
  })
})

describe('getCardSubtitle', () => {
  const options = { meta: NOTE_META, linkTitles: LINK_TITLES }

  it("shows a Dynamic Link's record by its title, with its doctype and name", () => {
    const layout = getCardLayout(NOTE_CARDS, NOTE_META)
    const row = {
      reference_doctype: 'CRM Deal',
      reference_docname: 'CRM-DEAL-1',
    }
    expect(getCardSubtitle(row, layout, options)).toEqual({
      label: 'Acme Corp',
      doctype: 'CRM Deal',
      name: 'CRM-DEAL-1',
    })
  })

  it("shows a Link's record by its title, else its name", () => {
    const layout = getCardLayout({ subtitle: 'deal' }, NOTE_META)
    expect(getCardSubtitle({ deal: 'CRM-DEAL-1' }, layout, options)).toEqual({
      label: 'Acme Corp',
      doctype: 'CRM Deal',
      name: 'CRM-DEAL-1',
    })
    expect(getCardSubtitle({ deal: 'CRM-DEAL-9' }, layout, options).label).toBe(
      'CRM-DEAL-9',
    )
  })

  it('shows another field as text, and nothing when empty', () => {
    const layout = getCardLayout({ subtitle: 'kind' }, NOTE_META)
    expect(getCardSubtitle({ kind: 'Call' }, layout, options)).toEqual({
      label: 'Call',
    })
    expect(getCardSubtitle({ kind: '' }, layout, options)).toBeNull()
    const noSubtitle = getCardLayout({}, NOTE_META)
    expect(getCardSubtitle({ kind: 'Call' }, noSubtitle, options)).toBeNull()
  })
})

describe('getCardBody', () => {
  const layout = getCardLayout(NOTE_CARDS, NOTE_META)
  const body = (content) => getCardBody({ content }, layout, NOTE_META)

  it('keeps list bullets and numbers, one item a line', () => {
    expect(body('<ul><li>SSO</li><li>Sandbox</li></ul>')).toBe(
      '• SSO\n• Sandbox',
    )
    expect(body('<ol><li>Confirm seats</li><li>Book kickoff</li></ol>')).toBe(
      '1. Confirm seats\n2. Book kickoff',
    )
    expect(
      body(
        '<p>Needs</p><ul><li><p>250+ staff</p></li><li><p>SSO</p></li></ul>',
      ),
    ).toBe('Needs\n• 250+ staff\n• SSO')
  })

  it('drops bold and headings to plain lines', () => {
    expect(
      body('<h2>Wins</h2><p><strong>Day 1</strong>: pipeline review.</p>'),
    ).toBe('Wins\nDay 1: pipeline review.')
  })

  it('runs no script and shows a plain text field as it is', () => {
    expect(body('<p>Hi<script>window.x = 1</script></p>')).toBe('Hi')
    expect(window.x).toBeUndefined()
    const plain = getCardLayout({ body: 'summary' }, NOTE_META)
    expect(getCardBody({ summary: 'a < b\n' }, plain, NOTE_META)).toBe('a < b')
    expect(body('')).toBe('')
  })
})

describe('getCardMenu', () => {
  const labels = (menu) =>
    menu.map((group) => group.options.map((option) => option.label))
  const noop = () => {}

  it('is Open, Open full page and Copy link, the row actions, then Delete', () => {
    const menu = getCardMenu({
      open: noop,
      openFullPage: noop,
      copyLink: noop,
      rowOptions: [{ label: 'Pin', onClick: noop }],
      remove: noop,
    })
    expect(labels(menu)).toEqual([
      ['Open', 'Open full page', 'Copy link'],
      ['Pin'],
      ['Delete'],
    ])
    expect(menu[2].options[0].theme).toBe('red')
  })

  it('has no Edit, and leaves out what the record or user lacks', () => {
    const menu = getCardMenu({ open: noop, copyLink: noop })
    expect(labels(menu)).toEqual([['Open', 'Copy link']])
  })
})

describe('view types', () => {
  it("are a views.json's, with its default view", () => {
    expect(getViewTypes('FCRM Note')).toEqual(['list', 'cards'])
    expect(getDefaultViewType('FCRM Note')).toBe('cards')
    expect(getViewTypes('CRM Deal')).toEqual(['list', 'group_by', 'kanban'])
    expect(getDefaultViewType('CRM Deal')).toBe('list')
  })

  it('offer Kanban only with a field to split by', () => {
    const select = { fieldname: 'status', fieldtype: 'Select' }
    expect(getAllowedViews([select], 'CRM Deal')).toEqual([
      'list',
      'group_by',
      'kanban',
    ])
    expect(getAllowedViews([], 'CRM Deal')).toEqual(['list', 'group_by'])
    expect(getAllowedViews([select], 'FCRM Note')).toEqual(['list', 'cards'])
  })

  it("report a views.json's unknown view type and a default not in its views", () => {
    expect(
      getViewsProblems({ views: ['list', 'cards'], default_view: 'cards' }),
    ).toEqual([])
    expect(getViewsProblems({}).length).toBe(0)
    const problems = getViewsProblems({
      views: ['list', 'gallery'],
      default_view: 'kanban',
    })
    expect(problems.map((p) => [p.code, p.path, p.level])).toEqual([
      ['unknown_item', 'views', 'error'],
      ['unknown_item', 'default_view', 'error'],
    ])
    expect(problems[0].message).toContain('gallery')
    expect(getViewsProblems({ views: 'cards' })[0].path).toBe('views')
  })
})

describe('checkCardKeys', () => {
  const types = { title: 'Data', content: 'Text Editor', notes: 'Long Text' }
  const check = (value) => {
    const problems = []
    checkCardKeys(value, types, (problem) => problems.push(problem))
    return problems.map((p) => [p.code, p.path])
  }

  it('passes a text body, 1–6 lines and two footer fields', () => {
    expect(check(NOTE_CARDS)).toEqual([])
    expect(check({ body: 'notes', bodyLines: 6 })).toEqual([])
  })

  it('refuses a body that is not a text field, lines outside 1–6, a long footer', () => {
    expect(check({ body: 'title' })).toEqual([['wrong_type', 'body']])
    expect(check({ bodyLines: 0 })).toEqual([['wrong_type', 'bodyLines']])
    expect(check({ bodyLines: 2.5 })).toEqual([['wrong_type', 'bodyLines']])
    expect(check({ footer: ['a', 'b', 'c'] })).toEqual([
      ['wrong_shape', 'footer'],
    ])
  })
})

describe('a Dynamic Link list cell', () => {
  it("shows the linked record's title", () => {
    const column = {
      key: 'reference_docname',
      type: 'Dynamic Link',
      options: 'reference_doctype',
    }
    const record = {
      reference_doctype: 'CRM Lead',
      reference_docname: 'CRM-LEAD-1',
    }
    expect(getCell(column, record, { linkTitles: LINK_TITLES }).label).toBe(
      'Sara Mehta',
    )
    const unknown = { ...record, reference_docname: 'CRM-LEAD-2' }
    expect(getCell(column, unknown, { linkTitles: LINK_TITLES }).label).toBe(
      'CRM-LEAD-2',
    )
  })
})

describe('a Text Editor list cell', () => {
  it('is one line, each block and list item apart', () => {
    const column = { key: 'content', type: 'Text Editor' }
    const record = {
      content:
        '<ol><li>Confirm seats</li><li>Book kickoff</li></ol><p>Done</p>',
    }
    expect(getCell(column, record).label).toBe(
      '1. Confirm seats 2. Book kickoff Done',
    )
  })
})
