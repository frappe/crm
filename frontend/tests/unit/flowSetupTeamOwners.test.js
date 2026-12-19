import { describe, expect, it } from 'vitest'
import {
  getInviteChanges,
  parseEmails,
  parsePeople,
  toRole,
} from '@/components/FlowSetup/pieces/team'
import {
  getOwnerLine,
  getPendingShareUsers,
  getPeople,
  getPrefillDraft,
  getRuleType,
  getSavedDraft,
  splitPicks,
} from '@/components/FlowSetup/pieces/owners'

const ME = 'sara@brightdesk.in'
const STATUS = {
  setup_steps: {},
  users: [
    { name: 'ravi@brightdesk.in', full_name: 'Ravi Kumar' },
    { name: ME, full_name: 'Sara Ali' },
  ],
  invitations: [
    { name: 'inv-1', email: 'ana@brightdesk.in', role: 'Sales User' },
  ],
  lead_owner_rules: [],
}

describe('Team piece rules', () => {
  it('reads every email once, lowercased', () => {
    expect(
      parseEmails('Ravi@Brightdesk.in, ana@x.io ravi@brightdesk.in'),
    ).toEqual(['ravi@brightdesk.in', 'ana@x.io'])
    expect(parseEmails('no emails here')).toEqual([])
  })

  it('maps fill_piece roles to CRM roles', () => {
    expect(toRole('manager')).toBe('Sales Manager')
    expect(toRole('user')).toBe('Sales User')
    expect(toRole(undefined)).toBe('Sales User')
  })

  it('reads a people list with a header, roles and a row with no email', () => {
    const rows = parsePeople(
      'Name,Email,Role\nRavi Kumar,ravi@brightdesk.in,Manager\n"Ana",ana@brightdesk.in\nMeera,,user\n',
    )
    expect(rows).toEqual([
      {
        name: 'Ravi Kumar',
        email: 'ravi@brightdesk.in',
        role: 'Sales Manager',
      },
      { name: 'Ana', email: 'ana@brightdesk.in', role: 'Sales User' },
      { name: 'Meera', email: '', role: 'Sales User' },
    ])
  })

  it('reads pasted emails one a line', () => {
    expect(parsePeople('a@x.io\nb@x.io').map((row) => row.email)).toEqual([
      'a@x.io',
      'b@x.io',
    ])
  })

  it('sends new emails by role and cancels sent invites taken off the list', () => {
    const sent = [
      { name: 'inv-1', email: 'ana@x.io', role: 'Sales User', sent: true },
      { name: 'inv-2', email: 'old@x.io', role: 'Sales User', sent: true },
    ]
    const draft = [
      sent[0],
      { email: 'ravi@x.io', role: 'Sales Manager' },
      { email: 'mo@x.io', role: 'Sales User' },
    ]
    expect(getInviteChanges(draft, sent)).toEqual({
      toSend: { 'Sales Manager': ['ravi@x.io'], 'Sales User': ['mo@x.io'] },
      sendCount: 2,
      toCancel: [sent[1]],
    })
  })
})

describe('Owners piece rules', () => {
  const people = getPeople(STATUS, ME)

  it('lists me first, then users, then people invited', () => {
    expect(people.map((person) => [person.id, person.invited])).toEqual([
      [ME, false],
      ['ravi@brightdesk.in', false],
      ['ana@brightdesk.in', true],
    ])
  })

  it('starts with me taking turns with the people invited', () => {
    const draft = getSavedDraft(STATUS, people, ME)
    expect(draft).toEqual({
      mode: 'turns',
      turns: [ME, 'ana@brightdesk.in'],
      one: ME,
    })
  })

  it('gives it all to me when I invited no one', () => {
    const status = { ...STATUS, invitations: [] }
    const alone = getPeople(status, ME)
    expect(getSavedDraft(status, alone, ME)).toMatchObject({
      mode: 'one',
      one: ME,
    })
  })

  it('reads the saved rule back with its invitee picks', () => {
    const status = {
      ...STATUS,
      lead_owner_rules: [
        { name: 'New leads', disabled: 0, users: ['ravi@brightdesk.in'] },
      ],
      invitations: [{ ...STATUS.invitations[0], lead_owner_rule: 'New leads' }],
    }
    expect(getSavedDraft(status, people, ME).turns).toEqual([
      'ravi@brightdesk.in',
      'ana@brightdesk.in',
    ])
  })

  it('drops a saved user who is no longer a CRM user', () => {
    const status = {
      ...STATUS,
      lead_owner_rules: [
        { name: 'New leads', disabled: 0, users: [ME, 'gone@brightdesk.in'] },
      ],
    }
    expect(getSavedDraft(status, people, ME)).toMatchObject({
      mode: 'one',
      one: ME,
    })
  })

  it('lists an invitee once when I cannot get leads', () => {
    const status = { ...STATUS, users: [] }
    const invited = getPeople(status, 'Administrator')
    expect(getSavedDraft(status, invited, 'Administrator').turns).toEqual([
      'ana@brightdesk.in',
    ])
  })

  it('keeps a rule set to Load Balancing', () => {
    const rule = { name: 'New leads', disabled: 0, users: [ME] }
    const status = (type) => ({ lead_owner_rules: [{ ...rule, rule: type }] })
    expect(getRuleType(status('Load Balancing'))).toBe('Load Balancing')
    expect(getRuleType(status('Weighted Distribution'))).toBe('Round Robin')
    expect(getRuleType(STATUS)).toBe('Round Robin')
  })

  it('ignores a pick whose rule is gone', () => {
    const status = {
      ...STATUS,
      invitations: [{ ...STATUS.invitations[0], lead_owner_rule: 'New leads' }],
    }
    expect(getSavedDraft(status, people, ME).mode).toBe('turns')
  })

  it('reads a turned-off rule after a done step as by hand', () => {
    const status = {
      ...STATUS,
      setup_steps: { owners: 'done' },
      lead_owner_rules: [{ name: 'New leads', disabled: 1, users: [ME] }],
    }
    expect(getSavedDraft(status, people, ME).mode).toBe('hand')
  })

  it('asks the share question again while a turned-on rule leaves leads unowned', () => {
    const rule = { name: 'New leads', disabled: 0, users: [ME] }
    const status = { lead_owner_rules: [rule], unowned_leads: 4 }
    expect(getPendingShareUsers(status)).toEqual([ME])
    expect(getPendingShareUsers({ ...status, unowned_leads: 0 })).toEqual([])
    expect(
      getPendingShareUsers({
        ...status,
        lead_owner_rules: [{ ...rule, disabled: 1 }],
      }),
    ).toEqual([])
    // only invitees: no one to share them with yet
    expect(
      getPendingShareUsers({
        ...status,
        lead_owner_rules: [{ ...rule, users: [] }],
      }),
    ).toEqual([])
    expect(
      getPendingShareUsers({ unowned_leads: 4, lead_owner_rules: [] }),
    ).toEqual([])
  })

  it('takes a prefill from Flow, matching emails to people', () => {
    const draft = getSavedDraft(STATUS, people, ME)
    expect(
      getPrefillDraft(
        { mode: 'one', users: ['RAVI@brightdesk.in'] },
        draft,
        people,
      ),
    ).toMatchObject({ mode: 'one', one: 'ravi@brightdesk.in' })
    expect(getPrefillDraft({ mode: 'hand' }, draft, people).mode).toBe('hand')
  })

  it('sends users and invitees apart', () => {
    expect(splitPicks([ME, 'ana@brightdesk.in'], people)).toEqual({
      users: [ME],
      invitees: ['ana@brightdesk.in'],
    })
  })

  it('says who gets new leads', () => {
    const turns = { mode: 'turns', turns: [ME, 'ana@brightdesk.in'], one: ME }
    expect(getOwnerLine(turns, people)).toBe(
      'New leads take turns · Sara Ali, Ana (invited)',
    )
    expect(getOwnerLine({ ...turns, mode: 'one' }, people)).toBe(
      'New leads go to Sara Ali',
    )
    expect(getOwnerLine({ ...turns, mode: 'hand' }, people)).toBe(
      'New leads wait for you to assign them',
    )
  })
})
