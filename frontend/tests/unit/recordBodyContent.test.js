// What a record dialog draws (getDialogContent) and the full page's Overview tab
// (getOverviewTab), for a record script's body.
import { getDialogContent, getOverviewTab } from '@/utils/recordBody'
import { getRecordBodySkeleton } from '@/pageFiles/recordSkeletons'
import CallSkeleton, {
  hasPhoneMain,
} from '@pages/doctypes/crm_call_log/RecordBodySkeleton.vue'
import DefaultSkeleton from '@/components/GenericRecord/RecordBodySkeleton.vue'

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
    expect(getRecordBodySkeleton('CRM Call Log')).toEqual({
      component: CallSkeleton,
      hasPhoneMain,
      isOwn: true,
    })
  })

  it('is the default one, with no main button, without a file of its own', () => {
    for (const doctype of ['CRM Task', '']) {
      const skeleton = getRecordBodySkeleton(doctype)
      expect(skeleton.component).toBe(DefaultSkeleton)
      expect(skeleton.hasPhoneMain({ name: 'x' })).toBe(false)
      expect(skeleton.isOwn).toBe(false)
    }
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
