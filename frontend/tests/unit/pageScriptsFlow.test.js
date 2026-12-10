import { describe, expect, it, vi } from 'vitest'

const call = vi.fn()

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  frappeRequest: vi.fn(),
}))

const { getDiffNote, getFlowMessage, getLineDiff, readFlowTurn, useFlowDraft } =
  await import('@/components/PageScripts/flowDraft')

const CHECK = 'crm.api.scripts.check_script'
const SAVE = 'crm.api.scripts.save_script'
const flushPromises = () => new Promise((resolve) => setTimeout(resolve))

function toolCall(id, method, args = {}, name = 'call_api') {
  return {
    type: 'assistant_message',
    content: [{ type: 'tool_call', id, name, arguments: { method, args } }],
  }
}

function toolResult(id, result, isError = false) {
  return {
    type: 'tool_result',
    tool_call_id: id,
    is_error: isError,
    content: JSON.stringify({ action: CHECK, result }),
  }
}

const said = (text) => ({
  type: 'assistant_message',
  content: [{ type: 'text', text }],
})

describe('Page scripts Flow: the message', () => {
  it('gives Flow the page, the script, the request and how the dialog reads the draft', () => {
    const message = getFlowMessage({
      doctype: 'CRM Lead',
      name: 'Lost reason',
      script: 'export default {}',
      request: 'Hide the Calls tab',
    })
    expect(message).toContain('CRM Lead')
    expect(message).toContain('"Lost reason"')
    expect(message).toContain('export default {}')
    expect(message).toContain('Hide the Calls tab')
    expect(message).toContain('crm/page-scripts')
    expect(message).toMatch(/save only when I say so/i)
  })

  it('says a new script is new', () => {
    const message = getFlowMessage({
      doctype: 'CRM Lead',
      script: 'export default {\n}\n',
      isNew: true,
      request: 'Hide the Calls tab',
    })
    expect(message).toMatch(/new script/i)
  })
})

describe('Page scripts Flow: reading a turn', () => {
  it('takes the draft from the last check_script call and its result', () => {
    const turn = readFlowTurn(
      [
        toolCall('1', 'crm.api.scripts.get_script_context', {}),
        toolResult('1', {}),
        toolCall('2', CHECK, { doctype: 'CRM Lead', script: 'first' }),
        toolResult('2', { problems: [{ level: 'error', message: 'x' }] }),
        toolCall('3', CHECK, { doctype: 'CRM Lead', script: 'second' }),
        toolResult('3', { problems: [], summary: 'Hides tab calls.' }),
        said('Done: the Calls tab is hidden.'),
        { type: 'run_ended', reason: 'done' },
      ],
      'CRM Lead',
    )
    expect(turn.draft).toEqual({
      script: 'second',
      name: null,
      problems: [],
      summary: 'Hides tab calls.',
    })
    expect(turn.answer).toBe('Done: the Calls tab is hidden.')
    expect(turn.status).toBe('answered')
    expect(turn.steps.map((step) => [step.method, step.done])).toEqual([
      ['get_script_context', true],
      ['check_script', true],
      ['check_script', true],
    ])
    expect(turn.steps[1].problems).toBe(1)
  })

  it('reads a check made through run_action', () => {
    const turn = readFlowTurn(
      [
        {
          type: 'assistant_message',
          content: [
            {
              type: 'tool_call',
              id: '1',
              name: 'run_action',
              arguments: {
                action: CHECK,
                args: { doctype: 'CRM Lead', script: 'drafted' },
              },
            },
          ],
        },
      ],
      'CRM Lead',
    )
    expect(turn.draft.script).toBe('drafted')
    expect(turn.status).toBe('working')
    expect(turn.steps[0].done).toBe(false)
  })

  it("takes the draft's name from new_name", () => {
    const turn = readFlowTurn(
      [
        toolCall('1', CHECK, {
          doctype: 'CRM Lead',
          script: 's',
          new_name: ' Hide calls ',
        }),
      ],
      'CRM Lead',
    )
    expect(turn.draft.name).toBe('Hide calls')
  })

  it('leaves out a check of another page', () => {
    const turn = readFlowTurn(
      [toolCall('1', CHECK, { doctype: 'CRM Deal', script: 'deal' })],
      'CRM Lead',
    )
    expect(turn.draft).toBeNull()
  })

  it('a question back has no draft, and keeps the suggested replies', () => {
    const turn = readFlowTurn(
      [
        said('Which tab should I hide?'),
        { type: 'replies_suggested', replies: ['Calls', 'Tasks'] },
        { type: 'run_ended', reason: 'done' },
      ],
      'CRM Lead',
    )
    expect(turn.draft).toBeNull()
    expect(turn.answer).toBe('Which tab should I hide?')
    expect(turn.replies).toEqual(['Calls', 'Tasks'])
  })

  it('a run error or a paused run is not an answer', () => {
    const failed = readFlowTurn(
      [{ type: 'run_error', message: 'Model refused' }],
      'CRM Lead',
    )
    expect(failed).toMatchObject({ status: 'error', error: 'Model refused' })
    const paused = readFlowTurn(
      [{ type: 'run_ended', reason: 'paused' }],
      'CRM Lead',
    )
    expect(paused.status).toBe('needs_you')
  })
})

describe('Page scripts Flow: a save Flow asks for', () => {
  const SCRIPT = 'export default { tabs: { calls: { hidden: true } } }'
  const SAVE_ARGS = {
    doctype: 'CRM Lead',
    view: 'Form',
    script: SCRIPT,
    new_name: 'Hide calls',
  }
  const beforeApproval = [
    { seq: 1, type: 'run_started' },
    {
      seq: 2,
      ...toolCall('C-1', CHECK, { doctype: 'CRM Lead', script: SCRIPT }),
    },
    { seq: 3, ...toolResult('C-1', { problems: [] }) },
    { seq: 4, ...toolCall('S-1', SAVE, SAVE_ARGS) },
    {
      seq: 5,
      type: 'approval_required',
      calls: [{ id: 'S-1', name: 'call_api', args: {} }],
    },
    { seq: 6, type: 'run_ended', reason: 'paused' },
  ]
  const afterApproval = [
    { seq: 7, type: 'run_started' },
    { seq: 8, ...toolResult('S-1', { saved: true, name: 'Hide calls' }) },
    { seq: 9, ...said('Saved as Hide calls.') },
    { seq: 10, type: 'run_ended', reason: 'done' },
  ]

  it('reads the row Flow saved', () => {
    const turn = readFlowTurn([...beforeApproval, ...afterApproval], 'CRM Lead')
    expect(turn.status).toBe('answered')
    expect(turn.saved).toEqual({
      rowName: 'Hide calls',
      script: SCRIPT,
      enabled: null,
    })
  })

  it('waits on the approval card, then keeps the turn as the run goes on', async () => {
    const served = [beforeApproval, afterApproval]
    call.mockReset()
    call.mockImplementation(async (method) => {
      if (method === 'crm.api.home.ask_flow') return { session: 'S-A' }
      if (method === 'frappe.flow.api.entries')
        return { entries: served.shift() || [] }
      return {}
    })
    const flow = useFlowDraft('CRM Lead')
    await flow.ask('Hide calls and save it', { script: '', isNew: true })
    await flushPromises()
    expect(flow.status.value).toBe('needs_you')
    expect(flow.state.approval).toMatchObject({ seq: 5, answers: {} })

    await flow.answerApproval('S-1', 'Approve')
    await flushPromises()
    expect(call).toHaveBeenCalledWith('frappe.flow.api.resume', {
      session: 'S-A',
      answers: { 'S-1': 'Approve' },
      approval_seq: 5,
    })
    expect(flow.status.value).toBe('answered')
    expect(flow.state.approval).toBe(null)
    // the check before the pause still counts
    expect(flow.turn.value.draft.script).toBe(SCRIPT)
    expect(flow.turn.value.saved.rowName).toBe('Hide calls')
  })
})

describe('Page scripts Flow: suggested replies', () => {
  it('reads on after the run ends until Flow suggests replies', async () => {
    vi.useFakeTimers()
    const served = [
      [
        { seq: 1, type: 'run_started' },
        { seq: 2, ...said('Done.') },
        { seq: 3, type: 'run_ended', reason: 'done' },
      ],
      [],
      [{ seq: 4, type: 'replies_suggested', replies: ['Hide Calls too'] }],
    ]
    call.mockReset()
    call.mockImplementation(async (method) => {
      if (method === 'crm.api.home.ask_flow') return { session: 'S-B' }
      if (method === 'frappe.flow.api.entries')
        return { entries: served.shift() || [] }
      return {}
    })
    const flow = useFlowDraft('CRM Lead')
    await flow.ask('Hide Notes', { script: '', isNew: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(flow.status.value).toBe('answered')
    expect(flow.turn.value.replies).toEqual([])
    await vi.advanceTimersByTimeAsync(3000)
    expect(flow.turn.value.replies).toEqual(['Hide Calls too'])
    const reads = call.mock.calls.filter(
      ([method]) => method === 'frappe.flow.api.entries',
    )
    await vi.advanceTimersByTimeAsync(10000)
    // it stops once the replies came
    expect(
      call.mock.calls.filter(
        ([method]) => method === 'frappe.flow.api.entries',
      ),
    ).toHaveLength(reads.length)
    vi.useRealTimers()
  })
})

describe('Page scripts Flow: line diff', () => {
  it('marks removed and added lines and keeps the rest', () => {
    const diff = getLineDiff('a\nb\nc', 'a\nB\nc\nd')
    expect(diff.lines.map((line) => [line.kind, line.text])).toEqual([
      ['same', 'a'],
      ['removed', 'b'],
      ['added', 'B'],
      ['same', 'c'],
      ['added', 'd'],
    ])
    expect(diff).toMatchObject({ added: 2, removed: 1 })
  })

  it('numbers lines as the new script has them', () => {
    const diff = getLineDiff('a\nb', 'b')
    expect(diff.lines.map((line) => line.number)).toEqual([null, 1])
  })
})

describe('Page scripts Flow: diff note', () => {
  it('counts one line and many lines', () => {
    expect(getDiffNote({ added: 1, removed: 0 })).toBe(
      '1 line added, 0 removed',
    )
    expect(getDiffNote({ added: 2, removed: 1 })).toBe(
      '2 lines added, 1 removed',
    )
  })
})
