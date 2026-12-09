// The full record page keeps a record body mounted on every tab and shows it in
// the Overview tab (RecordBodyOutlet), so the header the body sets stays.
import RecordBodyOutlet, {
  RECORD_BODY_TARGET,
} from '@/components/GenericRecord/RecordBodyOutlet.vue'
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  provide,
  ref,
  Teleport,
} from 'vue'

vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))

const mounted = vi.fn()
const Body = defineComponent({
  setup() {
    mounted()
    return () => h('p', { class: 'body' }, 'Outgoing Call')
  },
})

const tab = ref('overview')
const Page = defineComponent({
  setup() {
    const target = ref(null)
    provide(RECORD_BODY_TARGET, target)
    return () => [
      h('main', tab.value === 'overview' ? h(RecordBodyOutlet) : 'Details'),
      h('div', { hidden: true, class: 'holder' }, [
        h(Teleport, { to: target.value, disabled: !target.value }, [h(Body)]),
      ]),
    ]
  },
})

describe('RecordBodyOutlet', () => {
  it('shows the body in Overview, keeps it mounted on other tabs', async () => {
    const el = document.createElement('div')
    document.body.append(el)
    const app = createApp(Page)
    app.mount(el)
    const find = (selector) => el.querySelector(selector)
    await nextTick()
    expect(find('main .body')).not.toBeNull()

    tab.value = 'details'
    await nextTick()
    await nextTick()
    expect(find('main .body')).toBeNull()
    expect(find('.holder .body')).not.toBeNull()

    tab.value = 'overview'
    await nextTick()
    await nextTick()
    expect(find('main .body')).not.toBeNull()
    expect(mounted).toHaveBeenCalledTimes(1)
    app.unmount()
  })
})
