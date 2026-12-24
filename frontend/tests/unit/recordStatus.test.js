import {
  STATUS_LIMIT,
  applyFieldChange,
  applyStatusChange,
  getStatusLinkDoctype,
  getStatusOptions,
  getStatusQuery,
  hasStatusColors,
} from '@/utils/recordStatus'

// CRM Deal's status is a Link to CRM Deal Status, which gives each status a colour
const deal = {
  name: 'CRM Deal',
  fields: [
    { fieldname: 'status', fieldtype: 'Link', options: 'CRM Deal Status' },
  ],
}
const dealStatus = {
  name: 'CRM Deal Status',
  fields: [
    { fieldname: 'deal_status', fieldtype: 'Data' },
    { fieldname: 'color', fieldtype: 'Select' },
    { fieldname: 'position', fieldtype: 'Int' },
  ],
}
const records = [
  { name: 'Qualification', color: 'gray' },
  { name: 'Won', color: 'green' },
  { name: 'Lost', color: 'red' },
]
const vendor = {
  fields: [
    { fieldname: 'status', fieldtype: 'Select', options: '\nActive\nBlocked' },
  ],
}
const same = (status) => status

describe('getStatusLinkDoctype', () => {
  it("is a Link status's doctype, and null for a Select or no status", () => {
    expect(getStatusLinkDoctype(deal)).toBe('CRM Deal Status')
    expect(getStatusLinkDoctype(vendor)).toBe(null)
    expect(getStatusLinkDoctype({ fields: [] })).toBe(null)
    expect(getStatusLinkDoctype(null)).toBe(null)
  })
})

describe('hasStatusColors', () => {
  it('needs a color field on the status doctype', () => {
    expect(hasStatusColors(dealStatus)).toBe(true)
    expect(hasStatusColors({ fields: [{ fieldname: 'title' }] })).toBe(false)
    expect(hasStatusColors(null)).toBe(false)
  })
})

describe('getStatusQuery', () => {
  it("reads names and colours in the doctype's position order", () => {
    expect(getStatusQuery(dealStatus)).toEqual({
      doctype: 'CRM Deal Status',
      fields: ['name', 'color'],
      orderBy: 'position asc',
      pageLength: STATUS_LIMIT,
    })
  })

  it('orders by name when the doctype has no position', () => {
    const plain = { name: 'Stage', fields: [{ fieldname: 'color' }] }
    expect(getStatusQuery(plain).orderBy).toBe('name asc')
  })
})

describe('getStatusOptions', () => {
  it("lists a Select's options, without its blank one", () => {
    const options = getStatusOptions(vendor, { translate: same })
    expect(options).toEqual([
      { value: 'Active', label: 'Active' },
      { value: 'Blocked', label: 'Blocked' },
    ])
  })

  it("lists a Link status's records with their colours", () => {
    const options = getStatusOptions(deal, { records, translate: same })
    expect(options).toEqual([
      { value: 'Qualification', color: 'gray', label: 'Qualification' },
      { value: 'Won', color: 'green', label: 'Won' },
      { value: 'Lost', color: 'red', label: 'Lost' },
    ])
  })

  it("keeps a script's statuses only, in the script's order", () => {
    const statuses = ['Lost', { name: 'Won' }, 'Unknown']
    const options = getStatusOptions(deal, {
      records,
      statuses,
      translate: same,
    })
    expect(options.map((option) => option.value)).toEqual(['Lost', 'Won'])
  })

  it('labels each option with `translate`', () => {
    const translate = (status) => `[${status}]`
    const options = getStatusOptions(deal, { records, translate })
    expect(options[1]).toMatchObject({ value: 'Won', label: '[Won]' })
  })

  it('has none while the records load', () => {
    expect(getStatusOptions(deal, { records: null, translate: same })).toEqual(
      [],
    )
  })
})

describe('applyStatusChange', () => {
  const setBy = (doc) => async (status) => (doc.status = status)

  it('saves a status the hook lets through', async () => {
    const doc = { status: 'Qualification' }
    expect(await applyStatusChange(doc, 'Won', setBy(doc))).toBe(true)
    expect(doc.status).toBe('Won')
  })

  it('does not save when the hook sets the status back', async () => {
    const doc = { status: 'Qualification' }
    const hook = async (status) => {
      doc.status = status
      doc.status = 'Qualification'
    }
    expect(await applyStatusChange(doc, 'Lost', hook)).toBe(false)
    expect(doc.status).toBe('Qualification')
  })

  it('puts the status back when the hook throws', async () => {
    const doc = { status: 'Qualification' }
    const hook = async (status) => {
      doc.status = status
      throw new Error('cancelled')
    }
    expect(await applyStatusChange(doc, 'Lost', hook)).toBe(false)
    expect(doc.status).toBe('Qualification')
  })

  it('keeps the values the hook sets with the status', async () => {
    const doc = { status: 'Qualification' }
    const hook = async (status) => {
      doc.status = status
      doc.lost_reason = 'Price'
    }
    expect(await applyStatusChange(doc, 'Lost', hook)).toBe(true)
    expect(doc).toEqual({ status: 'Lost', lost_reason: 'Price' })
  })
})

describe('applyFieldChange', () => {
  it("runs any field's hook and saves the value it lets through", async () => {
    const doc = { stage: 'Open' }
    const hook = async (value) => (doc.stage = value)
    expect(await applyFieldChange(doc, 'stage', 'Closed', hook)).toBe(true)
    expect(doc.stage).toBe('Closed')
  })

  it('puts the value back when the hook throws', async () => {
    const doc = { stage: 'Open' }
    const hook = async (value) => {
      doc.stage = value
      throw new Error('no')
    }
    expect(await applyFieldChange(doc, 'stage', 'Closed', hook)).toBe(false)
    expect(doc.stage).toBe('Open')
  })
})
