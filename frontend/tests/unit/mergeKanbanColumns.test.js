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
})
