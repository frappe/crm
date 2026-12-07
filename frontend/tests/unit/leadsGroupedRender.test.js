import { computed, createApp, defineComponent, h, reactive, ref } from 'vue'

// Leads draws the old Group button's table with ViewControls' currentFilters,
// which ViewControls computes from the filters Leads passes it. A new filters
// object on each render made Leads render again without end, and froze the tab.
const renders = { groupTable: 0 }

const stub = (name) => ({
  default: defineComponent({ name, render: () => null }),
})

vi.mock('@/components/UserAvatar.vue', () => stub('UserAvatar'))
vi.mock('@/components/ViewBreadcrumbs.vue', () => stub('ViewBreadcrumbs'))
vi.mock('@/components/MultipleAvatar.vue', () => stub('MultipleAvatar'))
vi.mock('@/components/CustomActions.vue', () => stub('CustomActions'))
vi.mock('@/components/Icons/PhoneIcon.vue', () => stub('PhoneIcon'))
vi.mock('@/components/Icons/NoteIcon.vue', () => stub('NoteIcon'))
vi.mock('@/components/Icons/TaskIcon.vue', () => stub('TaskIcon'))
vi.mock('@/components/Icons/IndicatorIcon.vue', () => stub('IndicatorIcon'))
vi.mock('@/components/Icons/LeadsIcon.vue', () => stub('LeadsIcon'))
vi.mock('@/components/LayoutHeader.vue', () => stub('LayoutHeader'))
vi.mock('@/components/ListViews/LeadsListView.vue', () => stub('LeadsListView'))
vi.mock('@/components/ListViews/EmptyState.vue', () => stub('EmptyState'))
vi.mock('@/components/Kanban/KanbanView.vue', () => stub('KanbanView'))
vi.mock('@/components/Kanban/KanbanActivityCounts.vue', () =>
  stub('KanbanActivityCounts'),
)
vi.mock('@/components/Modals/LeadModal.vue', () => stub('LeadModal'))
vi.mock('@/components/GroupSummaryTable.vue', () => ({
  default: defineComponent({
    name: 'GroupSummaryTable',
    props: { settings: Object, filters: Object, doctype: String },
    setup() {
      return () => {
        renders.groupTable++
        return h('div')
      }
    },
  }),
}))
// as the real one: currentFilters is computed from the filters prop
vi.mock('@/components/ViewControls.vue', () => ({
  default: defineComponent({
    name: 'ViewControls',
    props: { filters: Object },
    setup(props, { expose }) {
      expose({
        groupSummary: computed(() => ({ fields: ['status'], aggregates: [] })),
        currentFilters: computed(() => ({ ...props.filters })),
      })
      return () => null
    },
  }),
}))
vi.mock('@/composables/briefFilter', () => ({
  useBriefFilter: () => ({
    filters: computed(() => ({})),
    label: ref(''),
    ready: ref(true),
    clear: () => {},
  }),
}))
vi.mock('@/composables/doctypeModal', () => ({
  useDoctypeModal: () => ({ showModal: () => {} }),
}))
vi.mock('@/composables/telephony', () => ({ callEnabled: ref(false) }))
vi.mock('@/composables/useBroadcast', () => ({
  useBroadcast: () => ({ on: () => {} }),
}))
vi.mock('@/composables/useTimelinePreferences', () => ({
  timestampCell: () => null,
}))
vi.mock('@/composables/onboarding', () => ({
  useCrmOnboarding: () => ({ completeStep: () => {} }),
}))
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({
    getFormattedPercent: () => '',
    getFormattedFloat: () => '',
    getFormattedCurrency: () => '',
  }),
}))
vi.mock('@/stores/global', () => ({ globalStore: () => ({ makeCall() {} }) }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({}) }),
}))
vi.mock('@/stores/statuses', () => ({
  statusesStore: () => ({ getLeadStatus: () => ({}) }),
}))
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture: () => {} }),
}))
vi.mock('vue-router', () => ({
  useRoute: () => reactive({ params: { viewType: 'list' }, query: {} }),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}))

const { default: Leads } = await import('@/pages/Leads.vue')

describe('Leads grouped by the Group button', () => {
  it('renders the group table without rendering again on each render', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const app = createApp(Leads)
    for (const name of ['Button', 'Avatar', 'Tooltip', 'Dropdown']) {
      app.component(name, { render: () => null })
    }
    app.mount(document.createElement('div'))
    await new Promise((resolve) => setTimeout(resolve))
    app.unmount()

    expect(renders.groupTable).toBeGreaterThan(0)
    expect(renders.groupTable).toBeLessThan(5)
    const logged = [...errors.mock.calls, ...warnings.mock.calls].flat()
    expect(logged.join(' ')).not.toMatch(/Maximum recursive updates/)
  })
})
