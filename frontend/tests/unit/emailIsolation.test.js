import { createApp, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import EmailContent from '@/components/Activities/EmailContent.vue'

vi.mock('frappe-ui', () => ({
  useColorScheme: () => ({ resolvedColorScheme: ref('light') }),
}))

describe('email isolation', () => {
  it.each(['', '<div class="gmail_quote">Earlier message</div>'])(
    'keeps email text and strips active content with quote %s',
    (quote) => {
      const host = document.createElement('div')
      const app = createApp(EmailContent, {
        content: '<p onclick="noop()">Hello</p><script>noop()</script>' + quote,
      })
      app.mount(host)
      const frame = host.querySelector('iframe')
      expect(frame.hasAttribute('sandbox')).toBe(true)
      expect(frame.getAttribute('sandbox')).not.toContain('allow-scripts')
      const html = frame.getAttribute('srcdoc')
      expect(html).toContain("script-src 'none'")
      expect(html).toContain('Hello')
      expect(html).not.toContain('noop')
      if (quote) expect(html).toContain('Earlier message')
      app.unmount()
    },
  )
})
