// CRM's own create actions on the Leads and Deals lists (crm_lead/list.js,
// crm_deal/list.js) and a site script's hooks joined with them.
import { reactive } from 'vue'

const call = vi.hoisted(() => vi.fn())
vi.mock('frappe-ui', () => ({ call, toast: { error: vi.fn() } }))
const openActionForm = vi.hoisted(() => vi.fn())
vi.mock('@/utils/actionForm', () => ({ openActionForm }))
const statuses = {
  leadStatuses: {
    data: [{ name: 'New' }, { name: 'Contacted' }],
    list: { promise: Promise.resolve() },
  },
  dealStatuses: {
    data: [{ name: 'Qualification' }, { name: 'Won' }],
    list: { promise: Promise.resolve() },
  },
}
vi.mock('@/stores/statuses', () => ({ statusesStore: () => statuses }))
const completeStep = vi.fn()
vi.mock('@/composables/onboarding', () => ({
  useCrmOnboarding: () => ({ completeStep }),
}))
vi.mock('@/stores/session', () => ({ sessionStore: () => ({ user: 'a@b.c' }) }))
const capture = vi.fn()
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture }),
}))

const { default: leadList } = await import('@pages/doctypes/crm_lead/list.js')
const { default: dealList } = await import('@pages/doctypes/crm_deal/list.js')
const { mergeAction } = await import('@/pageScripts/actions')
const { runPageAction } = await import('@/pageScripts/items')
const { mergeCreate } = await import('@/pageScripts/merge')

function makePage() {
  return {
    user: { name: 'sam@a.com' },
    call: vi.fn(async (method, args) =>
      args.doc?.doctype ? { name: 'CRM-LEAD-9', ...args.doc } : 'CRM-DEAL-9',
    ),
    open: vi.fn(),
    reload: vi.fn(),
  }
}

// the list's create with a site script's create after it, as merge.js joins them
function createWith(crm, site) {
  const page = makePage()
  const layers = [crm, site].filter(Boolean).map((item) => ({
    actionLayers: [{ item, page, report: vi.fn(), path: 'create' }],
  }))
  return { action: mergeAction(mergeCreate(layers).actionLayers), page }
}

// open the form where New was pressed and press Create with `typed` added
async function submitWith(action, opened, typed = {}) {
  let options
  openActionForm.mockImplementationOnce(async (given) => {
    options = given
    return { result: await given.submit({ ...given.values, ...typed }, {}) }
  })
  await runPageAction(action, { values: opened, reload: false })
  return options
}

// the open form's page.fields, which a beforeRun's setError marks
const dialogFields = {
  setError: (fieldname, message) =>
    Object.assign(new Error(message), { fieldname }),
}

beforeEach(() => vi.clearAllMocks())

describe('New lead', () => {
  it('opens Quick Entry 3xl wide, with 1-10, the user and the first status', async () => {
    const { action, page } = createWith(leadList.create)
    const options = await submitWith(
      action,
      {},
      { first_name: 'Asha', website: 'acme.in' },
    )
    expect(options.form).toEqual({ doctype: 'CRM Lead', layout: 'Quick Entry' })
    expect(options.size).toBe('3xl')
    expect(options.values).toEqual({
      no_of_employees: '1-10',
      lead_owner: 'sam@a.com',
      status: 'New',
    })
    expect(page.call).toHaveBeenCalledWith('frappe.client.insert', {
      doc: {
        doctype: 'CRM Lead',
        no_of_employees: '1-10',
        lead_owner: 'sam@a.com',
        status: 'New',
        first_name: 'Asha',
        website: 'https://acme.in',
      },
    })
    expect(page.open).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-9')
    expect(capture).toHaveBeenCalledWith('lead_created')
    expect(completeStep).toHaveBeenCalledWith(
      'create_first_lead',
      expect.any(Function),
    )
  })

  it('keeps where New was pressed: a kanban column’s status, a linked tab’s owner', async () => {
    const { action } = createWith(leadList.create)
    const options = await submitWith(action, {
      status: 'Contacted',
      lead_owner: 'jo@a.com',
    })
    expect(options.values).toMatchObject({
      status: 'Contacted',
      lead_owner: 'jo@a.com',
    })
  })

  it('stops at a mobile no or email that cannot be one, keeping the form open', async () => {
    const { action, page } = createWith(leadList.create)
    openActionForm.mockImplementationOnce(async ({ submit }) => {
      await expect(
        submit({ mobile_no: 'abc' }, dialogFields),
      ).rejects.toMatchObject({ fieldname: 'mobile_no' })
      await expect(
        submit({ email: 'asha' }, dialogFields),
      ).rejects.toMatchObject({ fieldname: 'email' })
      return null
    })
    await runPageAction(action, { reload: false })
    expect(page.call).not.toHaveBeenCalled()
  })
})

describe('New deal', () => {
  it('opens Quick Entry 3xl wide, an existing organization or contact swapping its section', async () => {
    const { action, page } = createWith(dealList.create)
    const options = await submitWith(
      action,
      { organization: 'Acme' },
      { annual_revenue: '1,00,000' },
    )
    expect(options.form).toEqual({
      doctype: 'CRM Deal',
      layout: 'Quick Entry',
      existing: {
        organization: 'organization_details_section',
        contact: 'contact_details_section',
      },
    })
    expect(options.size).toBe('3xl')
    // a linked Organization tab opens with it chosen: ActionFormDialog turns its switch on
    expect(options.values).toEqual({
      no_of_employees: '1-10',
      deal_owner: 'sam@a.com',
      status: 'Qualification',
      organization: 'Acme',
    })
    expect(page.call).toHaveBeenCalledWith(
      'crm.fcrm.doctype.crm_deal.crm_deal.create_deal',
      {
        doc: {
          no_of_employees: '1-10',
          deal_owner: 'sam@a.com',
          status: 'Qualification',
          organization: 'Acme',
          annual_revenue: '100000',
        },
      },
    )
    expect(page.open).toHaveBeenCalledWith('CRM Deal', 'CRM-DEAL-9')
    expect(capture).toHaveBeenCalledWith('deal_created')
  })
})

describe("a site script's hooks on CRM's create", () => {
  it.each([
    ['CRM Lead', leadList],
    ['CRM Deal', dealList],
  ])(
    '%s: defaults after CRM’s, beforeRun with setError, afterRun after CRM’s, and its dialogSize',
    async (doctype, list) => {
      const order = []
      const site = {
        defaults: (page, values) => ({
          source: 'Walk In',
          status: values.status,
        }),
        beforeRun: (page, values) => {
          order.push('site beforeRun')
          if (!values.next_step)
            throw page.fields.setError('next_step', 'Add a next step')
        },
        afterRun: () => order.push('site afterRun'),
        dialogSize: '5xl',
      }
      const { action, page } = createWith(list.create, site)
      page.open.mockImplementation(() => order.push('CRM afterRun'))
      let stop
      openActionForm.mockImplementationOnce(async (options) => {
        expect(options.values.source).toBe('Walk In')
        expect(options.size).toBe('5xl')
        stop = await options
          .submit({ ...options.values }, dialogFields)
          .catch((error) => error)
        return {
          result: await options.submit(
            { ...options.values, next_step: 'Call' },
            dialogFields,
          ),
        }
      })
      await runPageAction(action, { reload: false })
      expect(stop.fieldname).toBe('next_step')
      expect(page.call).toHaveBeenCalledTimes(1)
      expect(order).toEqual([
        'site beforeRun',
        'site beforeRun',
        'CRM afterRun',
        'site afterRun',
      ])
    },
  )
})

describe('the statuses New reads', () => {
  it('load before New runs: onOpen waits for them, and New waits for onOpen', () => {
    expect(leadList.onOpen()).toBe(statuses.leadStatuses.list.promise)
    expect(dealList.onOpen()).toBe(statuses.dealStatuses.list.promise)
  })
})

describe("a site's own New on CRM Deal", () => {
  it('replaces CRM’s dialog when the site sets create to a function', async () => {
    const { useListCreate } = await import('@/data/listScript')
    const siteCreate = vi.fn(() => 'CRM-DEAL-SITE')
    const page = makePage()
    const create = mergeCreate([
      {
        actionLayers: [
          { item: dealList.create, page, report: vi.fn(), path: 'create' },
        ],
      },
      (values) => siteCreate(page, values),
    ])
    const script = reactive({ ready: Promise.resolve(), create })
    const { create: pressNew } = useListCreate('CRM Deal', script, vi.fn())
    expect(await pressNew({ status: 'Won' })).toBe('CRM-DEAL-SITE')
    expect(siteCreate).toHaveBeenCalledWith(page, { status: 'Won' })
    expect(openActionForm).not.toHaveBeenCalled()
    expect(page.call).not.toHaveBeenCalled()
  })
})
