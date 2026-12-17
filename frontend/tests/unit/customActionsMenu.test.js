import { createApp, h, nextTick } from 'vue'

const sheets = []
vi.mock('frappe-ui', () => ({ Dropdown: { render: () => null } }))
vi.mock('@/components/DropdownSheet.vue', () => ({
  default: {
    props: ['options', 'title'],
    setup: (props) => () => (sheets.push(props.options), null),
  },
}))
vi.mock('@/components/Icon.vue', () => ({ default: { render: () => null } }))
vi.mock('@/composables/settings', () => ({ isMobileView: { value: false } }))

const { default: CustomActions } = await import(
  '@/components/CustomActions.vue'
)

async function menusFor(props) {
  sheets.length = 0
  const root = document.createElement('div')
  const app = createApp({ render: () => h(CustomActions, props) })
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.mount(root)
  await nextTick()
  app.unmount()
  return sheets.at(-1)
}

const pageItems = [
  { label: 'Copy record URL', onClick: () => {} },
  { label: 'Delete', theme: 'red', onClick: () => {} },
]

const labels = (groups) =>
  groups.map((group) => group.options.map((option) => option.label))

describe('CustomActions ⋯ with the page menu', () => {
  it('puts an old script menu and the page items in one ⋯', async () => {
    const scriptMenu = {
      group: 'Script',
      items: [{ label: 'Send quote', onClick: () => {} }],
    }
    const options = await menusFor({
      actions: [scriptMenu],
      menuActions: pageItems,
    })
    expect(labels(options)).toEqual([
      ['Send quote'],
      ['Copy record URL', 'Delete'],
    ])
  })

  it('shows ⋯ with the page items when no script adds actions', async () => {
    const options = await menusFor({ actions: [], menuActions: pageItems })
    expect(labels(options)).toEqual([['Copy record URL', 'Delete']])
  })

  it('keeps a labelled section of the page items in its place', async () => {
    const customize = {
      group: 'Customize',
      options: [{ label: 'Arrange page', onClick: () => {} }],
    }
    const options = await menusFor({
      actions: [],
      menuActions: [pageItems[0], customize, pageItems[1]],
    })
    expect(labels(options)).toEqual([
      ['Copy record URL'],
      ['Arrange page'],
      ['Delete'],
    ])
    expect(options.map((group) => Boolean(group.hideLabel))).toEqual([
      true,
      false,
      true,
    ])
  })
})
