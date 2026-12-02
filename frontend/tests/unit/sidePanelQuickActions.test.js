import { getSidePanelQuickActions } from '@/utils/sidePanelQuickActions'

function setup(options = {}) {
  const handlers = Object.fromEntries(
    ['call', 'email', 'website', 'attach', 'followUp', 'delete'].map((key) => [
      key,
      vi.fn(),
    ]),
  )
  const actions = getSidePanelQuickActions({
    canCall: true,
    canEmail: true,
    canDelete: true,
    scriptActions: [],
    handlers,
    ...options,
  })
  return { actions, handlers }
}

const keys = (actions) => actions.map((action) => action.key)

describe('getSidePanelQuickActions', () => {
  it('lists the built-in actions in the row order, icons only', () => {
    const { actions } = setup()
    expect(keys(actions)).toEqual([
      'call',
      'email',
      'website',
      'attach',
      'followUp',
      'delete',
    ])
    expect(actions.every((action) => action.iconOnly)).toBe(true)
  })

  it('puts a script action after Attach, with its own key and run', () => {
    const run = vi.fn()
    const { actions, handlers } = setup({
      scriptActions: [
        { key: 'delete', label: 'Mark as lost', icon: 'lucide-x', run },
      ],
    })
    expect(keys(actions)).toEqual([
      'call',
      'email',
      'website',
      'attach',
      'script:delete',
      'followUp',
      'delete',
    ])
    actions[4].run()
    expect(run).toHaveBeenCalled()
    expect(handlers.delete).not.toHaveBeenCalled()
  })

  it('leaves out a script action whose condition fails', () => {
    const { actions } = setup({
      scriptActions: [{ key: 'lost', label: 'Lost', condition: false }],
    })
    expect(keys(actions)).not.toContain('script:lost')
  })

  it('leaves out Call and Delete the user may not use', () => {
    const { actions } = setup({ canCall: false, canDelete: false })
    expect(keys(actions)).toEqual(['email', 'website', 'attach', 'followUp'])
  })

  it('disables Email without an email tab, and makes Delete red', () => {
    const { actions } = setup({ canEmail: false })
    const byKey = Object.fromEntries(actions.map((a) => [a.key, a]))
    expect(byKey.email.disabled).toBe(true)
    expect(byKey.delete.theme).toBe('red')
  })

  it('runs the handler of a built-in action', () => {
    const { actions, handlers } = setup()
    actions.find((action) => action.key === 'attach').run()
    expect(handlers.attach).toHaveBeenCalled()
  })
})
