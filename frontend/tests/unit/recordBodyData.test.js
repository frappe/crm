// A record body's data (record.js `body.data`): loaded once per record and kept,
// refreshed behind on each open and after a record dialog's write, forgotten on delete.
const requests = vi.hoisted(() => [])
const created = vi.hoisted(() => ({ count: 0 }))
vi.mock('frappe-ui', async (importOriginal) => {
  const { reactive } = await import('vue')
  return {
    ...(await importOriginal()),
    createResource: (options) => {
      created.count++
      const resource = reactive({ data: null, error: null })
      resource.reload = () => {
        requests.push(options.params)
        resource.data = { answer: requests.length }
      }
      return resource
    },
  }
})

import {
  forgetRecordBody,
  seedRecordBody,
  useRecordBodyData,
} from '@/data/recordBodyData'
import { announceRecordDialogWrite } from '@/utils/recordDialog'
import { effectScope, nextTick } from 'vue'

const body = {
  data: {
    url: 'crm.api.get_thing',
    params: (name) => ({ name }),
    seed: (row) => ({ contact: row._contact }),
  },
}

function open(name) {
  const scope = effectScope()
  const data = scope.run(() =>
    useRecordBodyData('CRM Call Log', name, () => body),
  )
  return { data, close: () => scope.stop() }
}

beforeEach(() => (requests.length = 0))

describe('useRecordBodyData', () => {
  it('draws a second open from the cache at once, and refreshes behind', () => {
    const first = open('c1')
    expect(first.data.data.value).toEqual({ answer: 1 })
    first.close()

    const second = open('c1')
    // the cached answer was there before the refresh asked again
    expect(requests).toEqual([{ name: 'c1' }, { name: 'c1' }])
    expect(second.data.data.value).toEqual({ answer: 2 })
    second.close()
  })

  it('reloads after a record dialog saves or deletes', async () => {
    const opened = open('c2')
    announceRecordDialogWrite('FCRM Note')
    await nextTick()
    expect(requests).toHaveLength(2)
    opened.close()
  })

  it('forgets a deleted record', () => {
    open('c3').close()
    open('c3').close()
    expect(created.count).toBe(3) // c1, c2, c3 once
    forgetRecordBody('CRM Call Log', 'c3')
    open('c3').close()
    expect(created.count).toBe(4)
  })

  it('draws a list row until its data loads', () => {
    seedRecordBody('CRM Call Log', {
      name: 'c4',
      _contact: { full_name: 'Acme' },
    })
    const scope = effectScope()
    const data = scope.run(() =>
      useRecordBodyData('CRM Call Log', 'c4', () => ({
        data: { ...body.data, url: '' },
      })),
    )
    expect(data.data.value).toEqual({ contact: { full_name: 'Acme' } })
    expect(data.isPartial.value).toBe(true)
    // the row itself, which the record's skeleton draws from
    expect(data.row).toMatchObject({ name: 'c4' })
    scope.stop()
  })
})
