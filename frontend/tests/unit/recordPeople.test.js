import {
  getEveryoneLevel,
  getPeopleLabel,
  getPeoplePills,
  getGrantableLevels,
  getLevelChanges,
  getLevelLabel,
  getShareLevel,
  getShareRights,
  getSharedPeople,
} from '@/utils/recordPeople'
import { describe, expect, it } from 'vitest'

const rows = [
  {
    user: 'rahul@acme.in',
    read: 1,
    write: 1,
    submit: 0,
    share: 0,
    everyone: 0,
  },
  {
    user: 'anita@acme.in',
    read: 1,
    write: 0,
    submit: 0,
    share: 1,
    everyone: 0,
  },
  { user: null, read: 1, write: 0, submit: 0, share: 0, everyone: 1 },
]

describe('share rows', () => {
  it('names each level', () => {
    expect(['read', 'write', 'submit'].map(getLevelLabel)).toEqual([
      'Can view',
      'Can edit',
      'Can submit',
    ])
  })

  it('reads the highest level a row grants', () => {
    expect(getShareLevel({ read: 1 })).toBe('read')
    expect(getShareLevel({ read: 1, write: 1 })).toBe('write')
    expect(getShareLevel({ read: 1, write: 1, submit: 1 })).toBe('submit')
  })

  it('lists people apart from the share with everyone', () => {
    expect(getSharedPeople(rows)).toEqual([
      { user: 'rahul@acme.in', level: 'write', canShare: false },
      { user: 'anita@acme.in', level: 'read', canShare: true },
    ])
    expect(getEveryoneLevel(rows)).toBe('read')
    expect(getEveryoneLevel(rows.slice(0, 2))).toBe(null)
    expect(getSharedPeople(null)).toEqual([])
  })
})

describe('share writes', () => {
  it('gives a new share every right up to its level', () => {
    expect(getShareRights('read')).toEqual({ read: 1, write: 0, submit: 0 })
    expect(getShareRights('write')).toEqual({ read: 1, write: 1, submit: 0 })
    expect(getShareRights('submit')).toEqual({ read: 1, write: 1, submit: 1 })
  })

  it('changes only the rights between two levels', () => {
    expect(getLevelChanges('read', 'write')).toEqual([['write', 1]])
    expect(getLevelChanges('write', 'read')).toEqual([['write', 0]])
    expect(getLevelChanges('read', 'submit')).toEqual([
      ['write', 1],
      ['submit', 1],
    ])
    expect(getLevelChanges('submit', 'read')).toEqual([
      ['write', 0],
      ['submit', 0],
    ])
    expect(getLevelChanges('submit', 'write')).toEqual([['submit', 0]])
    expect(getLevelChanges('write', 'write')).toEqual([])
  })

  it('offers only the levels the current user holds', () => {
    expect(getGrantableLevels({ read: 1 }, true)).toEqual(['read'])
    expect(getGrantableLevels({ read: 1, write: 1, submit: 1 }, false)).toEqual(
      ['read', 'write'],
    )
    expect(getGrantableLevels({ read: 1, write: 1, submit: 1 }, true)).toEqual([
      'read',
      'write',
      'submit',
    ])
  })
})

describe('phone people line', () => {
  const ana = { id: 'ana', name: 'Ana Silva' }
  const raj = { id: 'raj', name: 'Raj Mehta' }
  const lee = { id: 'lee', name: 'Lee' }

  it('shows a pill the user can change, even with nobody yet', () => {
    expect(
      getPeoplePills({
        canAssign: true,
        canShare: true,
        assignees: [],
        shared: [],
      }),
    ).toEqual(['assign', 'share'])
  })

  it('shows a read-only pill only when it has people', () => {
    expect(
      getPeoplePills({
        canAssign: false,
        canShare: false,
        assignees: [ana],
        shared: [],
      }),
    ).toEqual(['assign'])
    expect(
      getPeoplePills({
        canAssign: false,
        canShare: false,
        assignees: [],
        shared: [],
      }),
    ).toEqual([])
  })

  it('names people by first name while they fit, else counts the rest', () => {
    expect(getPeopleLabel([ana, raj], 2)).toBe('Ana, Raj')
    expect(getPeopleLabel([lee], 2)).toBe('Lee')
    expect(getPeopleLabel([ana, raj, lee], 2)).toBe('+1')
  })
})
