import { describe, expect, it, vi } from 'vitest'

vi.mock('frappe-ui', () => ({
  call: vi.fn(),
  frappeRequest: vi.fn(),
}))

const {
  getAutomationFlowMessage,
  getShownAutomationSteps,
  readAutomationFlowTurn,
} = await import('@/components/Settings/WorkflowAutomations/automationFlow')

function toolCall(id, method, args = {}) {
  return {
    type: 'assistant_message',
    content: [
      {
        type: 'tool_call',
        id,
        name: 'call_api',
        arguments: { method, args },
      },
    ],
  }
}

function toolResult(id, result, isError = false) {
  return {
    type: 'tool_result',
    tool_call_id: id,
    is_error: isError,
    content: JSON.stringify({ result }),
  }
}

describe('Workflow automations Flow message', () => {
  it('asks for the automation skill, validation and a disabled draft', () => {
    const message = getAutomationFlowMessage(
      'When a lead is created, assign it to me',
    )
    expect(message).toContain('crm/automations')
    expect(message).toMatch(/validate every action/i)
    expect(message).toMatch(/create the flow disabled/i)
    expect(message).toContain('When a lead is created, assign it to me')
  })

  it('identifies an existing automation and requires a whole-document save', () => {
    const message = getAutomationFlowMessage(
      'Add a notification action',
      'AUTO-00001',
    )
    expect(message).toContain('AUTO-00001')
    expect(message).toContain('frappe.client.get')
    expect(message).toContain('frappe.client.save')
    expect(message).toMatch(/preserve everything/i)
  })
})

describe('Workflow automations Flow turn', () => {
  it('reads the created Automation Flow from an approved insert', () => {
    const doc = {
      doctype: 'Automation Flow',
      title: 'Assign new leads',
      document_type: 'CRM Lead',
      enabled: 0,
    }
    const turn = readAutomationFlowTurn([
      toolCall(
        '1',
        'frappe.automation_engine.api.get_automation_capabilities',
        { doctype: 'CRM Lead' },
      ),
      toolResult('1', { triggers: ['Doc Created'] }),
      toolCall('2', 'frappe.client.insert', { doc }),
      toolResult('2', { ...doc, name: 'AUTO-00001' }),
      { type: 'run_ended', reason: 'done' },
    ])
    expect(turn.saved).toEqual({
      name: 'AUTO-00001',
      title: 'Assign new leads',
      document_type: 'CRM Lead',
      enabled: false,
      created: true,
    })
    expect(turn.status).toBe('answered')
    expect(turn.steps.map((step) => [step.method, step.done])).toEqual([
      ['get_automation_capabilities', true],
      ['insert', true],
    ])
  })

  it('ignores inserts for another DocType and calls made by subagents', () => {
    const other = toolCall('1', 'frappe.client.insert', {
      doc: { doctype: 'CRM Lead', first_name: 'Asha' },
    })
    const subagent = toolCall('2', 'frappe.client.insert', {
      doc: { doctype: 'Automation Flow', title: 'Hidden' },
    })
    subagent.subagent_id = 'subagent-1'
    const turn = readAutomationFlowTurn([
      other,
      toolResult('1', { name: 'CRM-LEAD-1' }),
      subagent,
      toolResult('2', { name: 'AUTO-00002' }),
    ])
    expect(turn.saved).toBeNull()
    expect(turn.steps).toHaveLength(1)
  })

  it('starts from the latest user message', () => {
    const turn = readAutomationFlowTurn([
      toolCall('1', 'frappe.client.insert', {
        doc: { doctype: 'Automation Flow', title: 'Earlier' },
      }),
      toolResult('1', { name: 'AUTO-00001' }),
      { type: 'user_message', content: 'Use a different owner' },
      { type: 'run_ended', reason: 'done' },
    ])
    expect(turn.saved).toBeNull()
  })

  it('reads an updated Automation Flow from an approved save', () => {
    const doc = {
      doctype: 'Automation Flow',
      name: 'AUTO-00001',
      title: 'Assign and notify',
      document_type: 'CRM Lead',
      enabled: 1,
    }
    const turn = readAutomationFlowTurn([
      toolCall('1', 'frappe.client.save', { doc }),
      toolResult('1', doc),
      { type: 'run_ended', reason: 'done' },
    ])
    expect(turn.saved).toEqual({
      name: 'AUTO-00001',
      title: 'Assign and notify',
      document_type: 'CRM Lead',
      enabled: true,
      created: false,
    })
  })
})

describe('Workflow automations Flow steps', () => {
  it('keeps the latest completed discovery and validation plus current work', () => {
    const shown = getShownAutomationSteps([
      {
        id: '1',
        method: 'get_automation_capabilities',
        done: true,
        failed: false,
      },
      {
        id: '2',
        method: 'validate_action_params',
        done: true,
        failed: false,
      },
      {
        id: '3',
        method: 'validate_action_params',
        done: true,
        failed: false,
      },
      { id: '4', method: 'insert', done: false, failed: false },
    ])
    expect(shown.map((step) => step.id)).toEqual(['1', '3', '4'])
  })
})
