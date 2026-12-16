import { describe, expect, it } from 'vitest'
import {
  ALWAYS,
  EMPTY,
  getConditionFields,
  getConditionKinds,
  getPickChanges,
  getSentences,
  getStatusField,
} from '@/components/CustomizeDialog/conditionPresets'
import {
  getOperators,
  readCondition,
  sayCondition,
  tokenize,
  writeCondition,
} from '@/components/CustomizeDialog/conditionText'

// a CRM Deal's fields, as get_form_layout returns them
const field = (fieldname, label, fieldtype, extra = {}) => ({
  fieldname,
  label,
  fieldtype,
  options: '',
  hidden: 0,
  ...extra,
})
const FIELDS = Object.fromEntries(
  [
    field('status', 'Status', 'Link', { options: 'CRM Deal Status' }),
    field('lost_reason', 'Lost Reason', 'Link', {
      options: 'CRM Lost Reason',
    }),
    field('lost_notes', 'Lost Notes', 'Text'),
    field('no_of_employees', 'No. of Employees', 'Select', {
      options: '\n1-10\n11-50\n51-200',
    }),
    field('deal_value', 'Deal Value', 'Currency'),
    field('closed_date', 'Closed Date', 'Date'),
    field('next_step', 'Next Step', 'Data'),
    field('is_primary', 'Is Primary', 'Check'),
    field('products', 'Products', 'Table'),
    field('sla_status', 'SLA Status', 'Select', {
      options: 'Failed\nFulfilled',
      hidden: 1,
    }),
  ].map((one) => [one.fieldname, one]),
)

const roundTrip = (text) => writeCondition(readCondition(text, FIELDS))

describe('Customize dialog conditions: reading and writing', () => {
  it('reads the written form back to the same rows and text', () => {
    const texts = [
      'eval:doc.status == "Won"',
      'eval:doc.lost_notes',
      'eval:!doc.lost_notes',
      'eval:doc.is_primary',
      'eval:!doc.is_primary',
      'eval:doc.status == "Won" && doc.deal_value > 100000',
      'eval:doc.status != "Lost" || doc.deal_value <= 5.5',
      'eval:["Won", "Lost"].includes(doc.status)',
      'eval:!["Price", "Other"].includes(doc.lost_reason)',
      'eval:doc.closed_date > "2026-01-01"',
      'eval:doc.next_step == "Call \\"them\\" && wait"',
    ]
    for (const text of texts) expect(roundTrip(text)).toBe(text)
  })

  it('reads rows as fieldname, operator and value', () => {
    expect(
      readCondition('eval:doc.status == "Won" && doc.deal_value >= 10', FIELDS),
    ).toEqual({
      join: 'and',
      rows: [
        { fieldname: 'status', operator: 'eq', value: 'Won' },
        { fieldname: 'deal_value', operator: 'gte', value: 10 },
      ],
    })
  })

  it('reads looser spellings of the same form', () => {
    expect(roundTrip("eval: doc.status==='Won'")).toBe(
      'eval:doc.status == "Won"',
    )
    expect(roundTrip('eval:doc.is_primary == 1')).toBe('eval:doc.is_primary')
    expect(roundTrip('eval:doc.is_primary === 0')).toBe('eval:!doc.is_primary')
    expect(roundTrip('eval:doc.is_primary != 1')).toBe('eval:!doc.is_primary')
  })

  it('reads a bare fieldname as "is set"', () => {
    expect(readCondition('lost_notes', FIELDS)).toEqual({
      join: 'and',
      rows: [{ fieldname: 'lost_notes', operator: 'set', value: '' }],
    })
    expect(readCondition('is_primary', FIELDS).rows[0].operator).toBe('on')
  })

  it('keeps && and || inside a string value as text, not as a join', () => {
    const text = 'eval:doc.next_step == "a && b || c"'
    expect(readCondition(text, FIELDS)).toEqual({
      join: 'and',
      rows: [{ fieldname: 'next_step', operator: 'eq', value: 'a && b || c' }],
    })
    expect(roundTrip(text)).toBe(text)
  })

  it('gives no rows for no text, and writes no rows as no text', () => {
    expect(readCondition('', FIELDS)).toEqual({ join: 'and', rows: [] })
    expect(readCondition('  ', FIELDS)).toEqual({ join: 'and', rows: [] })
    expect(readCondition(null, FIELDS)).toEqual({ join: 'and', rows: [] })
    expect(writeCondition({ join: 'or', rows: [] })).toBe('')
  })

  it('returns null for text the rows cannot show, so it stays as written', () => {
    const code = [
      'eval:doc.probability > 80 && (doc.status == "Negotiation" || doc.deal_owner == doc.owner)',
      'eval:doc.status == "Won" && doc.deal_value > 1 || doc.lost_notes',
      'eval:(doc.status == "Won")',
      'eval:doc.status == doc.lost_reason',
      'eval:doc.unknown_field == "x"',
      'eval:doc.status.startsWith("W")',
      'eval:frappe.user.has_role("Sales Manager")',
      'eval:doc.status == "Won";',
      'eval:doc.status == "Won" &&',
      'eval:doc.deal_value in [1, 2]',
      'eval:["Won"].includes(doc.deal_value)',
      'eval:doc.is_primary == 2',
      'eval:doc.status > "A"',
      'eval:doc.lost_notes > 3',
      'eval:doc.status == true',
      'eval:doc.status == "Won" # note',
      'status == "Won"',
      'eval:',
    ]
    for (const text of code) {
      expect(readCondition(text, FIELDS), text).toBeNull()
      expect(sayCondition(text, FIELDS)).toEqual({
        kind: 'code',
        text: text.trim(),
      })
    }
  })

  it('tokenizes quoted strings with escapes as one value', () => {
    expect(tokenize('doc.a == "x\\"y" && \'p&&q\'')).toEqual([
      { kind: 'word', text: 'doc' },
      { kind: 'sign', text: '.' },
      { kind: 'word', text: 'a' },
      { kind: 'sign', text: '==' },
      { kind: 'value', value: 'x"y' },
      { kind: 'sign', text: '&&' },
      { kind: 'value', value: 'p&&q' },
    ])
    expect(tokenize('doc.a == "open')).toBeNull()
  })

  it('says a condition as a sentence', () => {
    const say = (text) => sayCondition(text, FIELDS)
    expect(say('')).toEqual({ kind: 'empty', text: '' })
    expect(say('eval:doc.status == "Won"').text).toBe('Status is Won')
    expect(say('eval:!doc.lost_notes').text).toBe('Lost Notes is empty')
    expect(say('eval:doc.is_primary').text).toBe('Is Primary is on')
    expect(say('eval:doc.closed_date < "2026-06-01"').text).toBe(
      'Closed Date is before 2026-06-01',
    )
    expect(
      say('eval:["Won", "Lost"].includes(doc.status) || doc.deal_value > 5')
        .text,
    ).toBe('Status is one of Won, Lost or Deal Value is more than 5')
  })

  it('offers operators by the field’s kind', () => {
    const operators = (fieldname) =>
      getOperators(FIELDS[fieldname]).map((one) => one.value)
    expect(operators('status')).toEqual([
      'eq',
      'ne',
      'in',
      'nin',
      'set',
      'empty',
    ])
    expect(operators('is_primary')).toEqual(['on', 'off'])
    expect(operators('deal_value')).toContain('gte')
    expect(operators('next_step')).toEqual(['eq', 'ne', 'set', 'empty'])
  })
})

describe('Customize dialog conditions: ready sentences', () => {
  const sentences = getSentences(FIELDS, {
    ownFieldname: 'lost_notes',
    statusValues: ['Qualification', 'Won', 'Lost'],
  })
  const labels = (list) => list.map((one) => one.label)

  it('lists each status value and each Check "is on" before typing', () => {
    expect(labels(sentences.listed)).toEqual([
      'Status is Qualification',
      'Status is Won',
      'Status is Lost',
      'Is Primary is on',
    ])
    expect(sentences.listed[1].value).toBe('eval:doc.status == "Won"')
  })

  it('finds Select options, Check "is off" and set / empty for every field when typing', () => {
    const typed = labels(sentences.typed)
    expect(typed).toContain('No. of Employees is 11-50')
    expect(typed).toContain('Is Primary is off')
    expect(typed).toContain('Status is set')
    expect(typed).toContain('Closed Date is empty')
    expect(typed).not.toContain('No. of Employees is ')
  })

  it('leaves out the field itself, hidden fields and tables', () => {
    const names = getConditionFields(FIELDS, 'lost_notes').map(
      (one) => one.fieldname,
    )
    expect(names).not.toContain('lost_notes')
    expect(names).not.toContain('sla_status')
    expect(names).not.toContain('products')
    expect(labels(sentences.typed).join()).not.toContain('Lost Notes')
  })

  it('takes the status field only when it is a Select or a Link', () => {
    expect(getStatusField(FIELDS).fieldname).toBe('status')
    expect(
      getStatusField({ status: field('status', 'Status', 'Data') }),
    ).toBeNull()
    expect(getStatusField({})).toBeNull()
  })
})

describe('Customize dialog conditions: values said by title', () => {
  it('says each value through sayValue, such as a user’s name for an ID', () => {
    const fields = {
      deal_owner: field('deal_owner', 'Deal Owner', 'Link', {
        options: 'User',
      }),
    }
    const names = { gn2amb210m: 'Emma Clarke', k3x: 'Arjun Mehta' }
    const sayValue = (_, value) => names[value] ?? value
    expect(
      sayCondition('eval:doc.deal_owner == "gn2amb210m"', fields, sayValue)
        .text,
    ).toBe('Deal Owner is Emma Clarke')
    expect(
      sayCondition(
        'eval:["gn2amb210m", "k3x"].includes(doc.deal_owner)',
        fields,
        sayValue,
      ).text,
    ).toBe('Deal Owner is one of Emma Clarke, Arjun Mehta')
  })
})

describe('Customize dialog conditions: one picker per kind', () => {
  const [visible, required] = getConditionKinds()
  const won = 'eval:doc.status == "Won"'

  it('Always turns the switch on and keeps the saved text', () => {
    expect(getPickChanges(required, false, ALWAYS)).toEqual([['reqd', 1]])
  })

  it('Never clears both the switch and the text', () => {
    expect(getPickChanges(required, true, EMPTY)).toEqual([
      ['reqd', 0],
      ['mandatory_depends_on', ''],
    ])
    expect(getPickChanges(required, false, EMPTY)).toEqual([
      ['mandatory_depends_on', ''],
    ])
  })

  it('a sentence turns the switch off and sets the text', () => {
    expect(getPickChanges(required, true, won)).toEqual([
      ['reqd', 0],
      ['mandatory_depends_on', won],
    ])
  })

  it('Visible has no switch: Always is no condition', () => {
    expect(visible.switchKey).toBeUndefined()
    expect(visible.empty).toBe('Always')
    expect(getPickChanges(visible, false, EMPTY)).toEqual([['depends_on', '']])
    expect(getPickChanges(visible, false, won)).toEqual([['depends_on', won]])
  })
})
