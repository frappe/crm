// What a record dialog draws (getDialogContent) and the full page's Overview tab
// (getOverviewTab), for a record script's body.
import {
  expectsPhoneMain,
  getDialogContent,
  getOverviewTab,
  notePhoneMain,
} from '@/utils/recordBody'
import { getRecordBodySkeleton } from '@/doctypes/recordSkeletons'
import CallSkeleton from '@/doctypes/crm_call_log/RecordBodySkeleton.vue'
import { getSummaryRowCount } from '@/doctypes/crm_call_log/callColumns'

const body = { component: {} }
const saved = { isSaved: true, editing: false }

describe('getDialogContent', () => {
  it('never draws the form before a body: a skeleton waits for it', () => {
    // record.js still loading, then loaded with a body the scripts have not set
    expect(getDialogContent({ ...saved, fileBody: undefined })).toBe('skeleton')
    expect(getDialogContent({ ...saved, fileBody: body })).toBe('skeleton')
    expect(getDialogContent({ ...saved, fileBody: body, body })).toBe('body')
  })

  it('draws the form for a doctype with no body, a new record and Edit', () => {
    expect(getDialogContent({ ...saved, fileBody: null })).toBe('form')
    expect(getDialogContent({ isSaved: false, fileBody: body })).toBe('form')
    expect(
      getDialogContent({ ...saved, editing: true, fileBody: body, body }),
    ).toBe('form')
  })

  it('falls back to the form when the scripts ran and set no body', () => {
    expect(
      getDialogContent({ ...saved, fileBody: body, scriptsLoaded: true }),
    ).toBe('form')
  })
})

describe("a dialog's first skeleton", () => {
  it("is the doctype folder's own, before record.js loads", () => {
    expect(getRecordBodySkeleton('CRM Call Log')).toBe(CallSkeleton)
    expect(getRecordBodySkeleton('CRM Task')).toBeNull()
    expect(getRecordBodySkeleton('')).toBeNull()
  })

  it("keeps a phone sheet's main button place as the last body had it", () => {
    expect(expectsPhoneMain('Test Doctype')).toBe(true)
    notePhoneMain('Test Doctype', null)
    expect(expectsPhoneMain('Test Doctype')).toBe(false)
    notePhoneMain('Test Doctype', { label: 'Call back' })
    expect(expectsPhoneMain('Test Doctype')).toBe(true)
  })
})

describe('getOverviewTab', () => {
  it('is the Overview tab for a body, else none', () => {
    const outlet = {}
    expect(getOverviewTab(body, outlet)).toMatchObject({
      value: 'overview',
      label: 'Overview',
      component: outlet,
    })
    expect(getOverviewTab(null, outlet)).toBeNull()
    expect(getOverviewTab({}, outlet)).toBeNull()
  })
})

describe("a call summary skeleton's rows", () => {
  it('counts the lead or deal row, then each note and task once', () => {
    expect(getSummaryRowCount(null)).toBe(1)
    expect(
      getSummaryRowCount({
        note: 'N1',
        links: [
          { link_doctype: 'FCRM Note', link_name: 'N1' },
          { link_doctype: 'FCRM Note', link_name: 'N2' },
          { link_doctype: 'CRM Task', link_name: '7' },
          { link_doctype: 'Contact', link_name: 'C1' },
        ],
      }),
    ).toBe(4)
  })
})
