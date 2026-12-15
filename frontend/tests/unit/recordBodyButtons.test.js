// Where a record body's header actions draw (utils/recordBody.getBodyButtons).
import { getBodyButtons } from '@/utils/recordBody'

const call = { label: 'Call back', solid: true }
const lead = { label: 'Create Lead' }
const note = { label: 'Add Note' }

describe('getBodyButtons', () => {
  it('puts the buttons, then the main one, in the header on a computer', () => {
    expect(
      getBodyButtons({ primary: call, buttons: [lead], menu: [note] }),
    ).toEqual({ header: [lead, call], phoneMain: null, menu: [note] })
  })

  it('makes the main button the phone footer’s, the others go to ⋯', () => {
    expect(
      getBodyButtons({ primary: call, buttons: [lead], menu: [note] }, true),
    ).toEqual({ header: [], phoneMain: call, menu: [note, lead] })
  })

  it('takes the first button as the phone’s main one when there is no main', () => {
    expect(getBodyButtons({ buttons: [lead] }, true)).toEqual({
      header: [],
      phoneMain: lead,
      menu: [],
    })
    expect(getBodyButtons({}, true).phoneMain).toBeNull()
  })
})
