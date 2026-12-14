import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import {
  columnChip,
  fieldChip,
  newFieldChip,
  sectionChip,
  tabChip,
} from '@/components/CustomizeDialog/dragChip'

vi.mock('vue', async (importOriginal) => ({
  ...(await importOriginal()),
  onBeforeUnmount: () => {},
}))

describe('useSortDrag', () => {
  it('drags by the whole item, never from its options button', () => {
    const { options } = useSortDrag(() => {})
    expect(options.handle).toBe('[data-drag-handle]')
    expect(options.filter).toBe('[data-no-drag]')
    // a press on the options button still reaches its menu
    expect(options.preventOnFilter).toBe(false)
  })

  it('moves the items, unless Esc dropped the drag', () => {
    const onMove = vi.fn()
    const drag = useSortDrag(onMove)
    drag.onStart()
    drag.onUpdate([{ name: 'b' }, { name: 'a' }])
    drag.onEnd()
    expect(onMove).toHaveBeenCalledWith(['b', 'a'])

    onMove.mockClear()
    drag.onStart()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    drag.onUpdate([{ name: 'a' }, { name: 'b' }])
    drag.onEnd()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('takes the faded copy away before the drop, so a drop in place is no move', () => {
    const list = document.createElement('div')
    list.innerHTML = '<div data-name="a"></div><div data-name="b"></div>'
    const item = list.firstElementChild
    const drag = useSortDrag(() => {})
    drag.onStart({ item })
    expect(list.children).toHaveLength(3)
    // Sortable reads the drop index on the document, after the window
    let indexAtDrop = null
    const onDrop = () => (indexAtDrop = [...list.children].indexOf(item))
    document.addEventListener('pointerup', onDrop)
    document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    document.removeEventListener('pointerup', onDrop)
    expect(indexAtDrop).toBe(0)
    drag.onEnd()
  })

  describe('the hand', () => {
    // Sortable's fallback image, as it puts it on the body at drag start
    function startDrag(drag, item, press = { clientX: 100, clientY: 50 }) {
      const image = item.cloneNode(true)
      image.className = 'customize-drag-item'
      document.body.append(image)
      drag.options.onChoose({ originalEvent: press })
      drag.onStart({ item })
      return image
    }
    const makeList = (html) => {
      const list = document.createElement('div')
      list.innerHTML = html
      document.body.append(list)
      return list
    }
    afterEach(() => (document.body.innerHTML = ''))

    it('holds one line of icon, name and note, below and right of the pointer', () => {
      const list = makeList(
        '<div data-chip-label="Organization" data-chip-icon="lucide-link" data-chip-note="5 fields"><input></div>',
      )
      const drag = useSortDrag(() => {})
      const image = startDrag(drag, list.firstElementChild)
      expect(image.classList).toContain('customize-drag-chip')
      expect(image.querySelector('input')).toBeNull()
      expect(image.textContent).toBe('Organization5 fields')
      expect(image.firstElementChild.classList).toContain('lucide-link')
      expect([image.style.left, image.style.top]).toEqual(['112px', '66px'])
      drag.onEnd()
    })

    it('an item without a chip keeps its own look, off the pointer', () => {
      const list = makeList('<div class="customize-card"><b>People</b></div>')
      const drag = useSortDrag(() => {})
      const image = startDrag(drag, list.firstElementChild)
      expect(image.classList).not.toContain('customize-drag-chip')
      expect(image.innerHTML).toBe('<b>People</b>')
      expect([image.style.left, image.style.top]).toEqual(['112px', '66px'])
      drag.onEnd()
    })

    it('shows no line while the item would land where it is', async () => {
      const list = makeList('<div>a</div><div>b</div><div>c</div>')
      const [a, b] = list.children
      const drag = useSortDrag(() => {})
      startDrag(drag, a)
      expect(a.classList).toContain('customize-drag-home')
      b.after(a)
      await Promise.resolve()
      expect(a.classList).not.toContain('customize-drag-home')
      list.prepend(a)
      await Promise.resolve()
      // just before its faded copy is the same place too
      expect(a.classList).toContain('customize-drag-home')
      drag.onEnd()
      expect(a.classList).not.toContain('customize-drag-home')
    })

    it('Esc holds for a list the item came into from another', () => {
      const onMove = vi.fn()
      const panel = useSortDrag(() => {}, { leavesOrigin: false })
      const column = useSortDrag(onMove)
      const list = makeList('<div data-chip-label="Date"></div>')
      startDrag(panel, list.firstElementChild)
      expect(list.children).toHaveLength(1)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      column.onUpdate([{ name: 'type:Date' }])
      panel.onEnd()
      expect(onMove).not.toHaveBeenCalled()
    })
  })
})

describe('drag chips', () => {
  it('say what the hand holds in one line', () => {
    expect(
      fieldChip({
        fieldname: 'email',
        fieldtype: 'Data',
        options: 'Email',
        label: 'Email',
      }),
    ).toEqual({
      'data-chip-label': 'Email',
      'data-chip-icon': 'lucide-mail',
      'data-chip-note': undefined,
    })
    const columns = [
      { name: 'c1', fields: ['organization', 'website'] },
      { name: 'c2', fields: ['territory'] },
    ]
    expect(sectionChip({ label: 'Organization', columns })).toMatchObject({
      'data-chip-label': 'Organization',
      'data-chip-note': '3 fields',
    })
    expect(columnChip(columns[1])).toMatchObject({
      'data-chip-label': 'Column',
      'data-chip-note': '1 field',
    })
    expect(newFieldChip('Date')).toMatchObject({
      'data-chip-label': 'Date',
      'data-chip-note': 'New field',
    })
    expect(tabChip('Legal')).toEqual({
      'data-chip-label': 'Legal',
      'data-chip-icon': undefined,
      'data-chip-note': undefined,
    })
  })
})
