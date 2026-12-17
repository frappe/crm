import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent } from 'vue'

const deletedRecords = new Set()

vi.mock('frappe-ui', () => ({
  createResource: () => ({ data: null, reload: vi.fn() }),
}))
vi.mock('@/data/document', () => ({
  isDocumentDeleted: (doctype, name) =>
    deletedRecords.has(`${doctype}:${name}`),
}))
vi.mock('@framework/ui/components/ActivityTimeline/pagination', () => ({
  applyFirstPage: vi.fn(),
  createHistoryPagination: vi.fn(() => ({})),
  createPagedSources: vi.fn(),
  isPagedRow: () => false,
}))
vi.mock('@framework/ui/socket', () => ({ subscribeToDoc: () => () => {} }))

import { useRecordActivities } from '@/data/recordActivities'

function createSocket() {
  const handlers = {}
  return {
    on: (event, handler) => (handlers[event] = handler),
    off: (event) => delete handlers[event],
    emit: (event, data) => handlers[event]?.(data),
  }
}

function openRecordPage(socket) {
  let timeline
  const Page = defineComponent({
    setup() {
      timeline = useRecordActivities(
        'CRM Organization',
        'Acme',
        socket,
      ).timeline
      return () => null
    },
  })
  const app = createApp(Page)
  app.mount(document.createElement('div'))
  return { timeline, close: () => app.unmount() }
}

const docUpdate = { doctype: 'CRM Organization', name: 'Acme' }

describe('useRecordActivities refresh on doc_update', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    deletedRecords.clear()
  })

  it('refetches the timeline once after a save', async () => {
    const socket = createSocket()
    const { timeline, close } = openRecordPage(socket)
    socket.emit('doc_update', docUpdate)
    socket.emit('doc_update', docUpdate)
    await vi.runAllTimersAsync()
    expect(timeline.reload).toHaveBeenCalledTimes(1)
    close()
  })

  it('does not refetch a record this tab deleted', async () => {
    const socket = createSocket()
    const { timeline, close } = openRecordPage(socket)
    deletedRecords.add('CRM Organization:Acme')
    socket.emit('doc_update', docUpdate)
    await vi.runAllTimersAsync()
    expect(timeline.reload).not.toHaveBeenCalled()
    close()
  })

  it('drops a refresh still pending when the page closes', async () => {
    const socket = createSocket()
    const { timeline, close } = openRecordPage(socket)
    socket.emit('doc_update', docUpdate)
    close()
    await vi.runAllTimersAsync()
    expect(timeline.reload).not.toHaveBeenCalled()
  })
})
