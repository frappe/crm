// The built-in tab names the page script schema lists are the ones the generic
// record page draws: getRecordTabs's.
import schemaJson from '../../../crm/page_scripts/schema.json'
import { getRecordTabs } from '@/utils/recordPage'

function schemaTabs(page) {
  return [...schemaJson.views.Form.keys.tabs.pages[page].builtin].sort()
}

describe('built-in tab names in the page script schema', () => {
  it('are the generic record page tabs, desktop and phone', () => {
    const everything = {
      meta: {
        fields: [{ fieldname: 'email', options: 'Email' }],
        email_append_to: 1,
      },
      activities: [{ type: 'call' }, { type: 'task' }, { type: 'note' }],
      connections: [{ doctype: 'CRM Deal' }],
    }
    const drawn = [false, true].flatMap((isPhone) =>
      getRecordTabs({ ...everything, isPhone }).map((tab) =>
        tab.label.toLowerCase(),
      ),
    )
    expect([...new Set(drawn)].sort()).toEqual(schemaTabs('generic'))
  })
})
