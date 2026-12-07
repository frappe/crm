let tasks = []
const reloadRecordActivities = vi.fn()
vi.mock('@/data/recordActivities', () => ({
  getRecordTasks: () => tasks,
  reloadRecordActivities,
}))
const { markDone, reschedule, openTaskForm } = vi.hoisted(() => ({
  markDone: vi.fn(),
  reschedule: vi.fn(),
  openTaskForm: vi.fn(),
}))
vi.mock('@/composables/followUp', () => ({
  openTaskForm,
  useFollowUpChange: () => ({ markDone, reschedule }),
}))

const { getNextStepCommands } = await import(
  '@/components/FollowUp/nextStepCommands'
)

const RECORD = { doctype: 'CRM Lead', docname: 'L-1' }
const TASK = {
  name: 'T-1',
  title: 'Call back',
  status: 'Todo',
  due_date: '2026-12-08',
  all_day: 1,
}
const byLabel = (commands, label) => commands.find((c) => c.label === label)

describe('getNextStepCommands', () => {
  beforeEach(() => {
    tasks = [TASK]
    vi.clearAllMocks()
  })

  it('has none while the record has no next step', () => {
    tasks = []
    expect(getNextStepCommands(RECORD)).toEqual([])
  })

  it('marks the next step done, as its Done button does', () => {
    const done = byLabel(getNextStepCommands(RECORD), 'Mark next step done')
    expect(done.note).toContain('Call back')
    done.run()
    expect(markDone).toHaveBeenCalledWith(TASK)
  })

  it('reschedules it to a preset day in a second step', () => {
    const step = byLabel(getNextStepCommands(RECORD), 'Reschedule next step')
    const [today] = step.items
    expect(today.label).toBe('Today')
    today.run()
    expect(reschedule).toHaveBeenCalledWith(TASK, expect.any(String))
  })

  it('opens the task, which reloads the timeline once saved', () => {
    byLabel(getNextStepCommands(RECORD), 'Open next step').run()
    const [task, afterUpdate] = openTaskForm.mock.calls[0]
    expect(task).toBe(TASK)
    afterUpdate()
    expect(reloadRecordActivities).toHaveBeenCalledWith('CRM Lead', 'L-1')
  })
})
