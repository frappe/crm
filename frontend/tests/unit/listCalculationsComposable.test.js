import { useListCalculations } from '@/composables/listCalculations'
import { effectScope, nextTick, reactive, ref } from 'vue'

const calls = vi.hoisted(() => [])
const toasts = vi.hoisted(() => [])
const failNext = vi.hoisted(() => ({ value: false }))
vi.mock('frappe-ui', () => ({
  call: async (method, args) => {
    calls.push(args)
    if (failNext.value) {
      failNext.value = false
      throw Object.assign(new Error('x'), { messages: ['No read access'] })
    }
    return { amount: 400 }
  },
  toast: { error: (text) => toasts.push(text) },
}))

const meta = ref({ fields: [{ fieldname: 'amount', fieldtype: 'Currency' }] })

function setup({ calculations = null, editing = false } = {}) {
  const view = {
    settings: reactive({ columns: [{ key: 'amount' }], calculations }),
    filters: ref({ status: 'Open' }),
    loadCount: ref(0),
  }
  const isEditing = ref(editing)
  const scope = effectScope()
  const footer = scope.run(() =>
    useListCalculations({
      doctype: 'CRM Deal',
      view,
      meta,
      canShow: () => true,
      isEditing: () => isEditing.value,
    }),
  )
  return { view, isEditing, footer, scope }
}

const wait = async () => {
  await nextTick()
  await vi.advanceTimersByTimeAsync(400)
}

beforeEach(() => {
  vi.useFakeTimers()
  calls.length = 0
  toasts.length = 0
  failNext.value = false
})
afterEach(() => vi.useRealTimers())

describe('footer calculations', () => {
  it('shows the footer with calculations even while the list does not edit', async () => {
    const { footer } = setup({ calculations: { amount: 'sum' } })
    await wait()
    expect(footer.isShown.value).toBe(true)
    expect(calls).toEqual([
      {
        doctype: 'CRM Deal',
        calculations: { amount: 'sum' },
        filters: { status: 'Open' },
      },
    ])
    expect(footer.values.value).toEqual({ amount: 400 })
  })

  it('asks for nothing while no footer shows, and never toasts there', async () => {
    const { footer, isEditing } = setup()
    await wait()
    expect(footer.isShown.value).toBe(false)
    expect(calls).toEqual([])
    isEditing.value = true
    await wait()
    // an editable list shows the footer, but with no calculation there is nothing to ask
    expect(footer.isShown.value).toBe(true)
    expect(calls).toEqual([])
    expect(toasts).toEqual([])
  })

  it('loads again on every list load, debounced', async () => {
    const { view } = setup({ calculations: { amount: 'sum' } })
    await wait()
    view.loadCount.value++
    view.loadCount.value++
    await wait()
    expect(calls).toHaveLength(2)
    view.filters.value = { status: 'Won' }
    await wait()
    expect(calls.at(-1).filters).toEqual({ status: 'Won' })
  })

  it('shows a failure only while the footer shows', async () => {
    const { footer } = setup({ calculations: { amount: 'sum' } })
    failNext.value = true
    await wait()
    expect(toasts).toEqual(['No read access'])
    expect(footer.values.value).toEqual({})
  })
})
