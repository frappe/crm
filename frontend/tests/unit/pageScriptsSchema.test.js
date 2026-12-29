// The built-in tab names the page script schema lists are the ones the record
// pages draw: the generic page's getRecordTabs, and the tab lists of the
// Lead and Deal pages (desktop and phone).
import fs from 'node:fs'
import path from 'node:path'
import schemaJson from '../../../crm/page_scripts/schema.json'
import { getRecordTabs } from '@/utils/recordPage'

const PAGES = path.resolve(import.meta.dirname, '../../src/pages')

function schemaTabs(page) {
  return [...schemaJson.views.Form.keys.tabs.pages[page].builtin].sort()
}

// the `name: '…'` entries of a page's `const tabs = computed(…)` list
function pageTabs(file) {
  const source = fs.readFileSync(path.join(PAGES, file), 'utf8')
  const start = source.indexOf('const tabs = computed(')
  const block = source.slice(start, source.indexOf('mergeFormTabs(', start))
  return [...block.matchAll(/name: '([^']+)'/g)].map(([, name]) =>
    name.toLowerCase(),
  )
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

  it.each([
    ['deal', ['Deal.vue', 'MobileDeal.vue']],
    ['lead', ['Lead.vue', 'MobileLead.vue']],
  ])('are the %s page tabs', (page, files) => {
    const drawn = new Set(files.flatMap(pageTabs))
    expect([...drawn].sort()).toEqual(schemaTabs(page))
  })
})
