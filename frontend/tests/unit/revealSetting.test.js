import { findSettingRow } from '@/components/Settings/revealSetting'

function page(html) {
  const root = document.createElement('div')
  root.innerHTML = html
  return root
}

const ROW = (label, description, control = '<button>Pick</button>') => `
  <div class="row">
    <div class="text">
      <div> ${label} </div>
      <div>${description}</div>
    </div>
    ${control}
  </div>`

describe('finding a setting on its page', () => {
  it('gives the row around the label, its description and its control', () => {
    const root = page(
      ROW('Currency', 'Default currency') + ROW('Date Format', 'Dates'),
    )
    const row = findSettingRow(root, {
      label: 'Date Format',
      description: 'Dates',
    })
    expect(row.className).toBe('row')
    expect(row.textContent).toContain('Date Format')
  })

  it('skips the same word elsewhere, such as a picked value', () => {
    const root = page(
      ROW('Default Medium', 'Medium', '<button>Twilio</button>') +
        ROW('Twilio', 'Configure your Twilio integration'),
    )
    const row = findSettingRow(root, {
      label: 'Twilio',
      description: 'Configure your Twilio integration',
    })
    expect(row.textContent).toContain('Configure your Twilio integration')
    expect(row.textContent).not.toContain('Default Medium')
  })

  it('reads a description with markup as its text', () => {
    const root = page(ROW('Event Notifications', 'Sent <b>before</b> it'))
    expect(
      findSettingRow(root, {
        label: 'Event Notifications',
        description: 'Sent before it',
      }),
    ).not.toBeNull()
  })

  it('is null while the page has not drawn the setting', () => {
    expect(
      findSettingRow(page('<div>Loading</div>'), {
        label: 'Currency',
        description: 'Default currency',
      }),
    ).toBeNull()
  })
})
