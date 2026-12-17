import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'

const call = vi.fn()
const frappeRequest = vi.fn()

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    call: (...args) => call(...args),
    frappeRequest: (...args) => frappeRequest(...args),
    Badge: defineComponent({
      props: { label: String },
      setup: (props) => () => h('span', { class: 'badge' }, props.label),
    }),
    LoadingIndicator: defineComponent({ setup: () => () => h('i') }),
  }
})

const { default: PageScriptApproval } = await import(
  '@/components/PageScripts/PageScriptApproval.vue'
)

const OLD = 'export default {\n  tabs: { notes: { hidden: true } },\n}'
const NEW =
  'export default {\n  tabs: { notes: { hidden: true }, emails: { hidden: true } },\n}'

let app

async function mount(save) {
  const root = document.createElement('div')
  app = createApp(PageScriptApproval, {
    save: { doctype: 'CRM Lead', view: 'Form', ...save },
    state: { label: 'Needs your approval', class: '' },
  })
  app.config.globalProperties.__ = (text, args = []) =>
    text.replace(/\{(\d)\}/g, (_, index) => args[index])
  globalThis.__ = app.config.globalProperties.__
  app.mount(root)
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
  return root
}

afterEach(() => {
  app?.unmount()
  call.mockReset()
  frappeRequest.mockReset()
})

describe('PageScriptApproval', () => {
  it('shows a change to a script as a diff against the saved one, with its check', async () => {
    frappeRequest.mockResolvedValue([{ name: 'Hide notes', script: OLD }])
    call.mockResolvedValue({
      problems: [],
      summary: 'Hides the Notes and Emails tabs.',
    })
    const root = await mount({
      script: NEW,
      name: 'Hide notes',
      new_name: 'Hide notes and emails',
    })
    const text = root.textContent
    expect(text).toContain('Hide notes → Hide notes and emails')
    expect(
      [...root.querySelectorAll('.badge')].map((b) => b.textContent),
    ).toEqual(['Lead page', 'Changed'])
    expect(text).toContain('No problems. Hides the Notes and Emails tabs.')
    expect(text).toContain('1 line added, 1 removed')
    expect(call).toHaveBeenCalledWith('crm.api.customize.check_script', {
      doctype: 'CRM Lead',
      view: 'Form',
      script: NEW,
      name: 'Hide notes',
      new_name: 'Hide notes and emails',
    })
  })

  it('a new script is all added and reads no saved script', async () => {
    call.mockResolvedValue({ problems: [], summary: 'Hides tab notes.' })
    const root = await mount({ script: OLD, new_name: 'Hide notes' })
    expect(root.textContent).toContain('New script')
    expect(root.textContent).toContain('3 lines added, 0 removed')
    expect(frappeRequest).not.toHaveBeenCalled()
  })

  it('says so when the saved script cannot be read', async () => {
    frappeRequest.mockRejectedValue(new Error('403'))
    call.mockResolvedValue({ problems: [], summary: '' })
    const root = await mount({ script: NEW, name: 'Hide notes' })
    expect(root.textContent).toContain('Could not read the saved script')
  })

  it('says what blocks the save when the check finds errors', async () => {
    call.mockResolvedValue({
      problems: [{ level: 'error', message: 'Unknown tab' }],
      summary: '',
    })
    const root = await mount({ script: OLD, new_name: 'Hide notes' })
    expect(root.textContent).toContain('Fix 1 error to save.')
  })
})
