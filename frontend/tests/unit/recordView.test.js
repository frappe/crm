import {
  forgetRecordViews,
  getRecordView,
  rememberScroll,
  rememberTab,
} from '@/utils/recordView'

describe('record view memory', () => {
  beforeEach(forgetRecordViews)

  it('starts with no tab and no scroll', () => {
    expect(getRecordView('ToDo', 'a')).toEqual({ tab: null, scroll: {} })
  })

  it('keeps the tab and each tab scroll per record', () => {
    rememberTab('ToDo', 'a', 'activity')
    rememberScroll('ToDo', 'a', 'details', 240)
    rememberScroll('ToDo', 'a', 'activity', -120)

    expect(getRecordView('ToDo', 'a')).toEqual({
      tab: 'activity',
      scroll: { details: 240, activity: -120 },
    })
    expect(getRecordView('ToDo', 'b').tab).toBe(null)
    expect(getRecordView('Note', 'a').tab).toBe(null)
  })

  it('forgets the records visited longest ago past fifty', () => {
    for (let index = 0; index < 51; index++) {
      rememberTab('ToDo', String(index), 'activity')
    }
    expect(getRecordView('ToDo', '0').tab).toBe(null)
    expect(getRecordView('ToDo', '1').tab).toBe('activity')
  })
})
