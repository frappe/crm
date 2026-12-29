import { mergeKanbanColumns } from '@/utils/genericListView'

describe('mergeKanbanColumns', () => {
  it('drops a column whose value the server no longer lists', () => {
    const own = [{ name: 'Open' }, { name: 'Deleted Status' }]
    const result = mergeKanbanColumns(own, ['Open', 'Qualification'])
    expect(result.map((column) => column.name)).toEqual([
      'Open',
      'Qualification',
    ])
  })

  it('keeps a column the user hid even when the server omits it', () => {
    const own = [{ name: 'Open' }, { name: 'Won', delete: true }]
    const result = mergeKanbanColumns(own, ['Open'])
    expect(result.map((column) => column.name)).toEqual(['Open', 'Won'])
  })

  it('adds the hidden columns the server lists as hidden, after the shown ones', () => {
    const result = mergeKanbanColumns([], ['ann'], ['bob'])
    expect(result).toEqual([{ name: 'ann' }, { name: 'bob', delete: true }])
  })

  it('keeps a saved column the server now lists as hidden, as the user left it', () => {
    const own = [{ name: 'bob', color: 'red' }]
    const result = mergeKanbanColumns(own, ['ann'], ['bob'])
    expect(result).toEqual([{ name: 'bob', color: 'red' }, { name: 'ann' }])
  })
})
