// Edit fields in a record dialog (Task, Call Log, Note) hides it under the
// Customize dialog; closing that shows the record dialog again, unless the
// record was deleted meanwhile.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'

const flushPromises = () => new Promise((resolve) => setTimeout(resolve))
const host = vi.hoisted(() => ({ count: 1, call: null }))

vi.mock('frappe-ui', () => ({
  toast: { success: vi.fn() },
  call: (...args) => host.call(...args),
}))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), resolve: () => ({ href: '/x' }) }),
}))
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  return { isPhone: ref(false) }
})
vi.mock('@/composables/settings', () => ({ isMobileView: { value: false } }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => true }),
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))
vi.mock('@/data/document', () => ({ deleteDocument: vi.fn() }))

const { useRecordActions } = await import('@/composables/recordActions')
const { closeCustomizeDialog, customizeRequest } = await import(
  '@/components/CustomizeDialog/customizeDialog'
)

function editFields({ hideUnder = vi.fn(), close = vi.fn() } = {}) {
  const actions = useRecordActions({
    doctype: 'CRM Task',
    name: () => 'TASK-1',
    title: 'Task',
    document: reactive({ doc: { name: 'TASK-1' } }),
    permissions: reactive({ data: { permissions: {} } }),
    close,
    hideUnder,
  })
  const item = actions.value.menu
    .flatMap((group) => group.options || [group])
    .find((one) => one.label === 'Edit fields')
  item.onClick()
  return { hideUnder, close }
}

describe('Customize from a record dialog', () => {
  beforeEach(() => {
    host.count = 1
    host.call = vi.fn(async () => host.count)
    customizeRequest.value = null
  })

  it('opens on the record and hides the record dialog under it', async () => {
    const { close, hideUnder } = editFields()
    expect(customizeRequest.value).toMatchObject({
      doctype: 'CRM Task',
      docname: 'TASK-1',
      initialPart: 'Quick Entry',
    })
    await nextTick()
    expect(hideUnder.mock.calls).toEqual([[true]])
    expect(close).not.toHaveBeenCalled()
  })

  it('shows the record dialog again on the same record when Customize closes', async () => {
    const { hideUnder, close } = editFields()
    closeCustomizeDialog()
    await flushPromises()
    expect(host.call).toHaveBeenCalledWith('frappe.client.get_count', {
      doctype: 'CRM Task',
      filters: { name: 'TASK-1' },
    })
    expect(hideUnder.mock.calls).toEqual([[true], [false]])
    expect(close).not.toHaveBeenCalled()
    expect(customizeRequest.value).toBe(null)
  })

  it('just closes when the record was deleted meanwhile', async () => {
    host.count = 0
    const { hideUnder, close } = editFields()
    closeCustomizeDialog()
    await flushPromises()
    expect(hideUnder.mock.calls).toEqual([[true]])
    expect(close).toHaveBeenCalledOnce()
  })

  it('a host that cannot hide, such as a kanban card’s ⋯, closes', async () => {
    const { close } = editFields({ hideUnder: null })
    expect(customizeRequest.value.afterClose).toBe(null)
    await nextTick()
    expect(close).toHaveBeenCalledOnce()
    closeCustomizeDialog()
    await flushPromises()
    expect(host.call).not.toHaveBeenCalled()
  })
})
