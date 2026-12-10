import {
  getDiffNote,
  getFlowMessage,
  getLineDiff,
  readFlowTurn,
} from '@/components/PageScripts/flowDraft'

const CHECK = 'crm.api.scripts.check_script'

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
    expect(message).toContain(CHECK)
    expect(message).toContain('crm.api.scripts.get_script_context')
    expect(message).toMatch(/do not save/i)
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
