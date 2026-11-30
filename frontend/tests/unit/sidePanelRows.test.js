import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

vi.mock('frappe-ui', () => ({ createResource: vi.fn() }))

import { getLinkTitle } from '@/data/linkTitles'
import PanelTextarea from '@/components/Controls/PanelTextarea.vue'

describe('getLinkTitle', () => {
  const titles = { 'CRM Lead::CRM-LEAD-2026-00112': 'Barry Miles' }

  it("shows a Link value's record title", () => {
    const field = { fieldtype: 'Link', fieldname: 'lead', options: 'CRM Lead' }
    expect(getLinkTitle(titles, field, { lead: 'CRM-LEAD-2026-00112' })).toBe(
      'Barry Miles',
    )
  })

  it('reads the doctype of a Dynamic Link from its options field', () => {
    const field = {
      fieldtype: 'Dynamic Link',
      fieldname: 'reference_name',
      options: 'reference_doctype',
    }
    const doc = {
      reference_doctype: 'CRM Lead',
      reference_name: 'CRM-LEAD-2026-00112',
    }
    expect(getLinkTitle(titles, field, doc)).toBe('Barry Miles')
  })

  it('falls back to the name when the doctype shows no titles', () => {
    const field = {
      fieldtype: 'Link',
      fieldname: 'territory',
      options: 'CRM Territory',
    }
    expect(getLinkTitle(titles, field, { territory: 'USA' })).toBe('USA')
    expect(getLinkTitle(undefined, field, { territory: 'USA' })).toBe('USA')
  })
})

describe('PanelTextarea', () => {
  let app
  let host

  afterEach(() => {
    app?.unmount()
    host?.remove()
  })

  function mount(props) {
    const changes = []
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () =>
        h(PanelTextarea, { ...props, onChange: (v) => changes.push(v) }),
    })
    app.mount(host)
    return changes
  }

  it('shows six lines of text at rest, with no textarea', () => {
    mount({ modelValue: 'Send the revised quote.' })
    const rest = host.firstElementChild
    expect(host.querySelector('textarea')).toBeNull()
    expect(rest.className).toContain('line-clamp-6')
    expect(rest.textContent.trim()).toBe('Send the revised quote.')
  })

  it('shows the placeholder when empty', () => {
    mount({ modelValue: '', placeholder: 'Add Next Step...' })
    expect(host.firstElementChild.textContent.trim()).toBe('Add Next Step...')
    expect(host.firstElementChild.className).toContain('text-ink-gray-4')
  })

  it('opens a textarea on click and reports a change', async () => {
    const changes = mount({ modelValue: 'Old' })
    host.firstElementChild.click()
    await nextTick()
    await nextTick()
    const area = host.querySelector('textarea')
    expect(area).not.toBeNull()
    expect(area.getAttribute('data-slot')).toBe('control')
    area.value = 'New'
    area.dispatchEvent(new Event('change'))
    expect(changes).toEqual(['New'])
    area.dispatchEvent(new Event('blur'))
    await nextTick()
    expect(host.querySelector('textarea')).toBeNull()
  })

  it('keeps the text on Esc: it leaves the field, which saves it', async () => {
    mount({ modelValue: 'Old' })
    host.firstElementChild.click()
    await nextTick()
    await nextTick()
    const area = host.querySelector('textarea')
    let blurred = false
    area.blur = () => (blurred = true)
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(blurred).toBe(true)
  })

  it('stays shut when disabled', async () => {
    mount({ modelValue: 'Locked', disabled: true })
    host.firstElementChild.click()
    await nextTick()
    expect(host.querySelector('textarea')).toBeNull()
  })
})
