import { describe, expect, it } from 'vitest'
import {
  getClosedHash,
  getCustomizeHash,
  parseCustomizeHash,
} from '@/components/CustomizeDialog/customizeHash'
import { isLayerHash } from '@/utils/layerHash'
import { parseActivityHash } from '@/utils/activityHash'

describe('the Customize dialog hash', () => {
  it('names each part', () => {
    expect(getCustomizeHash('Details')).toBe('#customize/details')
    expect(getCustomizeHash('Side Panel')).toBe('#customize/side-panel')
    expect(getCustomizeHash('Inbox Panel')).toBe('#customize/inbox-panel')
    expect(getCustomizeHash('Quick Entry')).toBe('#customize/quick-entry')
    expect(getCustomizeHash('Required Fields')).toBe(
      '#customize/required-fields',
    )
    expect(getCustomizeHash('Grid Row:CRM Products')).toBe(
      '#customize/rows/CRM Products',
    )
  })

  it('reads back the part it names', () => {
    for (const part of [
      'Details',
      'Side Panel',
      'Inbox Panel',
      'Quick Entry',
      'Required Fields',
      'Grid Row:CRM Products',
    ])
      expect(parseCustomizeHash(getCustomizeHash(part))).toEqual({ part })
  })

  it('is no Customize hash without a known part', () => {
    for (const hash of [
      '',
      '#details',
      '#customize',
      '#customize/',
      '#customize/notes',
      '#customize/rows/',
    ])
      expect(parseCustomizeHash(hash)).toBeNull()
  })

  it('is a layer, not a tab', () => {
    expect(isLayerHash('#customize/details')).toBe(true)
    expect(parseActivityHash('#customize/details').tab).toBe('')
  })
})

describe('closing a Customize dialog that came with the page', () => {
  it('leaves the record page on the tab the part edits', () => {
    expect(getClosedHash('#customize/details')).toBe('#details')
    expect(getClosedHash('#customize/side-panel')).toBe('')
    expect(getClosedHash('#customize/rows/CRM Products')).toBe('')
  })
})
