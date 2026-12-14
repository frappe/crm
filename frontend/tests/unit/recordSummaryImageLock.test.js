import { createApp, h, nextTick } from 'vue'
import { Button } from 'frappe-ui'

vi.mock('@/components/GenericRecord/RecordQuickActions.vue', () => ({
  default: { render: () => h('div') },
}))

const { default: RecordSummary } = await import(
  '@/components/GenericRecord/RecordSummary.vue'
)

const meta = {
  name: 'CRM Deal',
  image_field: 'image',
  fields: [{ fieldname: 'image', fieldtype: 'Attach Image' }],
}
const fetchedMeta = {
  name: 'CRM Deal',
  image_field: 'organization_logo',
  fields: [
    {
      fieldname: 'organization',
      fieldtype: 'Link',
      options: 'CRM Organization',
    },
    {
      fieldname: 'organization_logo',
      fieldtype: 'Attach Image',
      fetch_from: 'organization.organization_logo',
    },
  ],
}

let mounted = []

async function mount(props) {
  const root = document.createElement('div')
  document.body.append(root)
  const app = createApp({
    render: () =>
      h(RecordSummary, { title: 'Acme deal', actions: [], ...props }),
  })
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.component('Button', Button)
  app.component('router-link', {
    props: ['to'],
    render() {
      return h('a', { 'data-source-link': '' }, this.$slots.default?.())
    },
  })
  app.mount(root)
  await nextTick()
  mounted.push(() => (app.unmount(), root.remove()))
  return root
}

const hasUpload = (root) => Boolean(root.querySelector('.lucide-upload'))
const hasRemove = (root) => Boolean(root.querySelector('.lucide-trash-2'))

afterEach(() => {
  mounted.forEach((unmount) => unmount())
  mounted = []
})

describe('side panel image while the page is arranged', () => {
  it('offers upload and remove on a record page', async () => {
    const root = await mount({ meta, doc: { image: '/files/logo.png' } })
    expect(hasUpload(root)).toBe(true)
    expect(hasRemove(root)).toBe(true)
  })

  it('takes no upload or remove while the image is locked', async () => {
    const root = await mount({
      meta,
      doc: { image: '/files/logo.png' },
      isImageLocked: true,
    })
    expect(root.querySelector('img')).not.toBeNull()
    expect(hasUpload(root)).toBe(false)
    expect(hasRemove(root)).toBe(false)
    // locked is not read only: the page says nothing about it
    expect(root.textContent).not.toContain('Read only')
  })

  it('does not link a fetched image to its source while locked', async () => {
    const doc = { organization: 'Acme', organization_logo: '/files/a.png' }
    const open = await mount({ meta: fetchedMeta, doc })
    expect(open.querySelector('[data-source-link]')).not.toBeNull()
    const locked = await mount({ meta: fetchedMeta, doc, isImageLocked: true })
    expect(locked.querySelector('[data-source-link]')).toBeNull()
  })
})
