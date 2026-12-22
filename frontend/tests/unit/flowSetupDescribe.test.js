import { describe, expect, it, vi } from 'vitest'

vi.mock('frappe-ui', () => ({
  call: vi.fn(),
  createResource: vi.fn(),
  toast: { error: vi.fn() },
}))

const { getNextPieceKey, getPiece } = await import(
  '@/components/FlowSetup/steps'
)
const { withContext } = await import('@/components/FlowSetup/setupAgent')

describe('the describe step', () => {
  it('opens after Website on a fresh run, then Channels', () => {
    const website = { sample_data: 'done', website: 'done' }
    expect(getNextPieceKey(website)).toBe('describe')
    expect(getNextPieceKey({ ...website, describe: 'done' })).toBe('channels')
    expect(getNextPieceKey({ ...website, describe: 'skipped' })).toBe(
      'channels',
    )
  })

  it('never opens on a site past Channels', () => {
    const past = { sample_data: 'done', website: 'done', channels: 'done' }
    expect(getPiece('describe').isDue(past)).toBe(false)
    expect(getNextPieceKey({ ...past, email: 'off', form: 'off' })).toBe(
      'import',
    )
    expect(
      getNextPieceKey({ ...past, email: 'off', form: 'off', import: 'off' }),
    ).toBe('team')
  })

  it('sends Flow no step context', () => {
    expect(withContext('We sell solar panels', 'describe', {})).toBe(
      'We sell solar panels',
    )
  })
})
