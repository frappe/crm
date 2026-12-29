import { getRecordDialogActions } from '@/utils/recordDialogActions'

const openDeal = {
  name: 'Redirect Action',
  label: 'Open Deal',
  onClick: vi.fn(),
}
const more = {
  name: 'more',
  label: 'More',
  items: [{ label: 'Archive', onClick: vi.fn() }],
}
const remove = { label: 'Delete', theme: 'red', onClick: vi.fn() }
const labels = (menu) => menu.map((group) => group.options.map((o) => o.label))

describe('getRecordDialogActions', () => {
  it('puts header buttons in the footer and header menus in ⋯ on a computer', () => {
    const { footer, menu } = getRecordDialogActions({
      headerItems: [openDeal, more],
      groups: [[remove]],
    })
    expect(footer).toEqual([openDeal])
    expect(labels(menu)).toEqual([['Archive'], ['Delete']])
    expect(menu[0].group).toBe('More')
  })

  it('puts header buttons in ⋯ on a phone, after Edit', () => {
    const edit = { label: 'Edit Call Log', onClick: vi.fn() }
    const close = vi.fn()
    const { footer, menu } = getRecordDialogActions({
      headerItems: [openDeal],
      isPhone: true,
      close,
      first: [edit],
      groups: [[false, remove]],
    })
    expect(footer).toEqual([])
    expect(labels(menu)).toEqual([['Edit Call Log', 'Open Deal'], ['Delete']])
    menu[0].options[1].onClick()
    expect(openDeal.onClick).toHaveBeenCalledWith(close)
  })

  it('puts header buttons in ⋯ when the host has no footer, as a kanban card', () => {
    const { footer, menu } = getRecordDialogActions({
      headerItems: [openDeal],
      hasFooter: false,
      groups: [[remove]],
    })
    expect(footer).toEqual([])
    expect(labels(menu)).toEqual([['Open Deal'], ['Delete']])
  })

  it("adds the record script's own quick actions, and drops empty groups", () => {
    const run = vi.fn()
    const { menu } = getRecordDialogActions({
      quickActions: [
        { key: 'copyLink', patch: true, condition: false },
        { key: 'follow', label: 'Follow', run },
      ],
      groups: [[], [remove]],
    })
    expect(labels(menu)).toEqual([['Follow'], ['Delete']])
    menu[0].options[0].onClick()
    expect(run).toHaveBeenCalled()
  })
})
