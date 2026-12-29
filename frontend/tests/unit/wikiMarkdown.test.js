import { describe, expect, it, vi } from 'vitest'
import { renderWikiPage, wikiFile } from '@/utils/wikiMarkdown'

vi.mock('@/utils', async () => {
  const { default: DOMPurify } = await import('dompurify')
  return { sanitizeHTML: (html) => DOMPurify.sanitize(html) }
})

function render(markdown) {
  const root = document.createElement('div')
  const { html, headings } = renderWikiPage(markdown)
  root.innerHTML = html
  return { root, headings }
}

describe('docs pages in Explore CRM', () => {
  it('loads files from the docs, also with spaces and brackets in the name', () => {
    const { root } = render('![](/files/call log (1).png)\n\n![](/files/a.mov)')
    expect(root.querySelector('img').getAttribute('src')).toBe(
      'https://docs.frappe.io/files/call%20log%20%281%29.png',
    )
    expect(root.querySelector('video').getAttribute('src')).toBe(
      'https://docs.frappe.io/files/a.mov',
    )
    expect(wikiFile('/files/a%20b.png')).toBe(
      'https://docs.frappe.io/files/a%20b.png',
    )
  })

  it('shows callouts, but not the ones that sell a trial', () => {
    const { root } = render(
      ':::note\nManagers **only**.\n:::\n\n:::tip\n[Try](https://frappecloud.com/dashboard/signup)\n:::\n',
    )
    expect(root.querySelectorAll('.callout')).toHaveLength(1)
    expect(root.querySelector('.callout strong').textContent).toBe('only')
    expect(root.textContent).not.toContain(':::')
  })

  it('marks links to other CRM pages and opens the rest in a new tab', () => {
    const { root } = render(
      '[a](/crm/automations/events#x) [b](/whatsapp/introduction) [c](#set-up)',
    )
    const [page, other, anchor] = root.querySelectorAll('a')
    expect(page.dataset.page).toBe('automations/events')
    expect(other.href).toBe('https://docs.frappe.io/whatsapp/introduction')
    expect(other.dataset.page).toBeUndefined()
    expect(anchor.target).toBe('')
  })

  it('lists the headings and drops scripts', () => {
    const { root, headings } = render(
      '## Set up `Twilio`\n\n### Step\n\n<img src="x.png" onerror="alert(1)"><script>alert(1)</script>',
    )
    expect(headings).toEqual([{ id: 'set-up-twilio', label: 'Set up Twilio' }])
    expect(root.querySelector('script')).toBeNull()
    expect(root.querySelector('img').hasAttribute('onerror')).toBe(false)
  })
})
